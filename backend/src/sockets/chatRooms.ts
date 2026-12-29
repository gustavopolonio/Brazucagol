import { db } from "@/lib/drizzle";
import { getPlayerClubMembership } from "@/repositories/clubMembersRepository";
import { getSocketServer } from "@/sockets/socketServer";

const CLUB_CHAT_ROOM_PREFIX = "chat:club:";

// A room instead of a broadcast to all: a socket is connected before its session is checked.
export const GLOBAL_CHAT_ROOM_NAME = "chat:global";

const lastRoomSyncByPlayerId = new Map<string, Promise<void>>();

export function buildClubChatRoomName(clubId: string): string {
  return `${CLUB_CHAT_ROOM_PREFIX}${clubId}`;
}

// Moves the player's sockets to the chat room of their current club. Called on connect, on every
// heartbeat, and right after a club change.
//
// Syncs of the same player run one at a time. Otherwise a heartbeat that read the old club before a
// transfer could finish after the transfer's own sync and put the player back in the old room.
export function syncPlayerClubChatRoom(playerId: string): Promise<void> {
  const previousRoomSync = lastRoomSyncByPlayerId.get(playerId) ?? Promise.resolve();

  const currentRoomSync = previousRoomSync.then(async () => {
    await applyPlayerClubChatRoom(playerId);

    if (lastRoomSyncByPlayerId.get(playerId) === currentRoomSync) {
      lastRoomSyncByPlayerId.delete(playerId);
    }
  });

  lastRoomSyncByPlayerId.set(playerId, currentRoomSync);

  return currentRoomSync;
}

// Never rejects: a failed sync must not fail a transfer or block the next syncs of the player.
async function applyPlayerClubChatRoom(playerId: string): Promise<void> {
  try {
    const socketServer = getSocketServer();
    const playerClubMembership = await getPlayerClubMembership({ db, playerId });
    const currentRoomName = playerClubMembership
      ? buildClubChatRoomName(playerClubMembership.clubId)
      : null;
    const playerSockets = await socketServer.in(`player:${playerId}`).fetchSockets();

    for (const playerSocket of playerSockets) {
      for (const roomName of Array.from(playerSocket.rooms)) {
        if (roomName.startsWith(CLUB_CHAT_ROOM_PREFIX) && roomName !== currentRoomName) {
          playerSocket.leave(roomName);
        }
      }

      if (currentRoomName) {
        playerSocket.join(currentRoomName);
      }
    }
  } catch (error) {
    console.warn(`Failed to sync club chat room for player ${playerId}`, error);
  }
}
