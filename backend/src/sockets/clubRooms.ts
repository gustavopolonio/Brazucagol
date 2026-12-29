import { db } from "@/lib/drizzle";
import { getPlayerClubMembership } from "@/repositories/clubMembersRepository";
import { getSocketServer } from "@/sockets/socketServer";

const CLUB_ROOM_PREFIX = "club:";

const lastRoomSyncByPlayerId = new Map<string, Promise<void>>();

export function buildClubRoomName(clubId: string): string {
  return `${CLUB_ROOM_PREFIX}${clubId}`;
}

// Match scores are sent to the rooms of the two clubs, not to a room per match. A new round needs no
// room change, and only a club change can make the room wrong. So the room is synced with the
// database on connect, on every heartbeat, and right after a transfer.
//
// Syncs of the same player run one at a time. Otherwise a heartbeat that read the old club before a
// transfer could finish after the transfer's own sync and put the player back in the old room.
export function syncPlayerClubRoom(playerId: string): Promise<void> {
  const previousRoomSync = lastRoomSyncByPlayerId.get(playerId) ?? Promise.resolve();

  const currentRoomSync = previousRoomSync.then(async () => {
    await applyPlayerClubRoom(playerId);

    if (lastRoomSyncByPlayerId.get(playerId) === currentRoomSync) {
      lastRoomSyncByPlayerId.delete(playerId);
    }
  });

  lastRoomSyncByPlayerId.set(playerId, currentRoomSync);

  return currentRoomSync;
}

// Never rejects: a failed sync must not fail a transfer or block the next syncs of the player.
async function applyPlayerClubRoom(playerId: string): Promise<void> {
  try {
    const socketServer = getSocketServer();
    const playerClubMembership = await getPlayerClubMembership({ db, playerId });
    const currentClubRoomName = playerClubMembership
      ? buildClubRoomName(playerClubMembership.clubId)
      : null;
    const playerSockets = await socketServer.in(`player:${playerId}`).fetchSockets();

    for (const playerSocket of playerSockets) {
      for (const roomName of Array.from(playerSocket.rooms)) {
        if (roomName.startsWith(CLUB_ROOM_PREFIX) && roomName !== currentClubRoomName) {
          playerSocket.leave(roomName);
        }
      }

      if (currentClubRoomName) {
        playerSocket.join(currentClubRoomName);
      }
    }
  } catch (error) {
    console.warn(`Failed to sync club room for player ${playerId}`, error);
  }
}
