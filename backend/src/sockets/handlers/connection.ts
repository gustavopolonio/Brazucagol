import { Socket } from "socket.io";
import {
  handleGameplaySocketConnected,
  handleGameplaySocketDisconnected,
} from "@/services/gameplayPresence";
import { resolvePlayerIdFromSocketToken } from "@/services/socketAuthentication";
import { syncPlayerClubRoom } from "@/sockets/clubRooms";

export async function authenticateSocketConnection(socket: Socket): Promise<boolean> {
  console.log("🔐 Socket auth payload:", socket.handshake.auth);

  const token = socket.handshake.auth?.token;
  const playerId = await resolvePlayerIdFromSocketToken({ token });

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

  socket.join(`player:${playerId}`);
  // Not awaited: the gameplay handlers are registered after this function, and events that arrive
  // before that are lost. They do wait for the presence, which creates the cooldowns.
  void syncPlayerClubRoom(playerId);
  await handleGameplaySocketConnected(playerId);
}

export function handleSocketDisconnected(socket: Socket): void {
  const playerId = socket.data.playerId;

  if (!playerId) {
    return;
  }

  handleGameplaySocketDisconnected();
}
