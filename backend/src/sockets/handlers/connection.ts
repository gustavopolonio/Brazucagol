import { Socket } from "socket.io";
import {
  endGameplayOnLogout,
  handleGameplaySocketConnected,
  handleGameplaySocketDisconnected,
} from "@/services/gameplayPresence";
import { resolvePlayerIdFromSocketHandshake } from "@/services/socketAuthentication";
import { GLOBAL_CHAT_ROOM_NAME, syncPlayerClubChatRoom } from "@/sockets/chatRooms";
import { AUTHENTICATED_PLAYERS_ROOM_NAME } from "@/sockets/emitter";

function resolveSocketPlayerId(socket: Socket): Promise<string | null> {
  return resolvePlayerIdFromSocketHandshake({
    requestHeaders: socket.handshake.headers,
    fallbackToken: socket.handshake.auth?.token,
  });
}

export async function authenticateSocketConnection(socket: Socket): Promise<boolean> {
  const playerId = await resolveSocketPlayerId(socket);

  if (!playerId) {
    socket.disconnect();
    return false;
  }

  socket.data.playerId = playerId;
  return true;
}

export async function handleSocketConnected(socket: Socket): Promise<void> {
  const playerId = socket.data.playerId;

  if (!playerId) {
    return;
  }

  socket.join([`player:${playerId}`, AUTHENTICATED_PLAYERS_ROOM_NAME, GLOBAL_CHAT_ROOM_NAME]);
  await Promise.all([handleGameplaySocketConnected(playerId), syncPlayerClubChatRoom(playerId)]);

  // A logout during the steps above may have missed this socket (not in the room yet) or cleared the
  // presence before it was started. The session is already deleted in both cases, so check it again.
  if (!(await resolveSocketPlayerId(socket))) {
    await endGameplayOnLogout(playerId);
  }
}

export function handleSocketDisconnected(socket: Socket): void {
  const playerId = socket.data.playerId;

  if (!playerId) {
    return;
  }

  handleGameplaySocketDisconnected();
}
