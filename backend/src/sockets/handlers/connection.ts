import { Socket } from "socket.io";
import {
  handleGameplaySocketConnected,
  handleGameplaySocketDisconnected,
} from "@/services/gameplayPresence";
import { resolvePlayerIdFromSocketHandshake } from "@/services/socketAuthentication";
import { AUTHENTICATED_PLAYERS_ROOM_NAME } from "@/sockets/emitter";

export async function authenticateSocketConnection(socket: Socket): Promise<boolean> {
  console.log("🔐 Socket auth payload:", socket.handshake.auth);

  const playerId = await resolvePlayerIdFromSocketHandshake({
    requestHeaders: socket.handshake.headers,
    fallbackToken: socket.handshake.auth?.token,
  });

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

  socket.join([`player:${playerId}`, AUTHENTICATED_PLAYERS_ROOM_NAME]);
  await handleGameplaySocketConnected(playerId);
}

export function handleSocketDisconnected(socket: Socket): void {
  const playerId = socket.data.playerId;

  if (!playerId) {
    return;
  }

  handleGameplaySocketDisconnected();
}
