import { db } from "@/lib/drizzle";
import { getPlayerClubMembership } from "@/repositories/clubMembersRepository";
import { getSocketServer } from "@/sockets/socketServer";

const CLUB_ROOM_PREFIX = "club:";

export function buildClubRoomName(clubId: string): string {
  return `${CLUB_ROOM_PREFIX}${clubId}`;
}

// Match scores are sent to the rooms of the two clubs, not to a room per match. A new round needs no
// room change, and only a club change can make the room wrong. So the room is synced with the
// database on connect, on every heartbeat, and right after a transfer.
export async function syncPlayerClubRoom(playerId: string): Promise<void> {
  try {
    const io = getSocketServer();
    const playerClubMembership = await getPlayerClubMembership({ db, playerId });
    const currentClubRoomName = playerClubMembership
      ? buildClubRoomName(playerClubMembership.clubId)
      : null;
    const playerSockets = await io.in(`player:${playerId}`).fetchSockets();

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
