import { Server } from "socket.io";
import {
  getSocketServer,
  setSocketServer as setSocketServerInstance,
} from "@/sockets/socketServer";

// Joined only after the session is checked. A socket is already connected (and receives `emitToAll`)
// while its session is still being checked.
export const AUTHENTICATED_PLAYERS_ROOM_NAME = "players:authenticated";

export function setSocketServer(server: Server) {
  setSocketServerInstance(server);
}

export function emitToPlayer(playerId: string, event: string, payload: unknown) {
  try {
    const io = getSocketServer();
    io.to(`player:${playerId}`).emit(event, payload);
  } catch {
    // Socket.IO server not initialized; ignore emits in worker-only processes.
  }
}

export function emitToAuthenticatedPlayers(event: string, payload: unknown) {
  emitToRooms([AUTHENTICATED_PLAYERS_ROOM_NAME], event, payload);
}

export function emitToRooms(roomNames: string[], event: string, payload: unknown) {
  try {
    const io = getSocketServer();
    io.to(roomNames).emit(event, payload);
  } catch {
    // Socket.IO server not initialized; ignore emits in worker-only processes.
  }
}

export function disconnectPlayerSockets(playerId: string) {
  getSocketServer().in(`player:${playerId}`).disconnectSockets(true);
}

export function emitToAll(event: string, payload: unknown) {
  try {
    const io = getSocketServer();
    io.emit(event, payload);
  } catch {
    // Socket.IO server not initialized; ignore emits in worker-only processes.
  }
}

export function disconnectPlayerSockets(playerId: string) {
  try {
    const io = getSocketServer();
    io.in(`player:${playerId}`).disconnectSockets();
  } catch {
    // Socket.IO server not initialized; there are no sockets in worker-only processes.
  }
}
