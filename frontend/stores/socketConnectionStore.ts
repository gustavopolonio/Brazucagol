import { create } from "zustand";

export type SocketConnectionStatus = "connected" | "connecting" | "disconnected" | "rejected";

/**
 * - `connection_lost`: it was connected and is trying again.
 * - `server_unreachable`: it could not connect and is trying again.
 * - `rejected_by_server`: the server closed the connection, for example because the session has no player.
 */
export type SocketConnectionError = "connection_lost" | "rejected_by_server" | "server_unreachable";

type SocketConnectionState = {
  lastError: SocketConnectionError | null;
  setConnection: (status: SocketConnectionStatus, lastError?: SocketConnectionError | null) => void;
  status: SocketConnectionStatus;
};

export const useSocketConnectionStore = create<SocketConnectionState>((set) => ({
  lastError: null,
  setConnection: (status, lastError = null) => set({ lastError, status }),
  status: "disconnected",
}));
