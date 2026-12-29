import { io } from "socket.io-client";

import { checkPlayerSession } from "@/lib/auth-client";
import { SERVER_URL } from "@/lib/server-url";
import { createGameSocketClient, type GameSocketClient } from "@/lib/socket-client";
import { useSocketConnectionStore } from "@/stores/socketConnectionStore";

let gameSocketClient: GameSocketClient | null = null;

/** The only socket of the app. `null` outside the browser and when the app runs on mock data. */
export function getGameSocketClient(): GameSocketClient | null {
  if (typeof window === "undefined" || !SERVER_URL) {
    return null;
  }

  const serverUrl = SERVER_URL;

  gameSocketClient ??= createGameSocketClient({
    checkSession: checkPlayerSession,
    // The browser authenticates every handshake with the Better Auth session cookie, so reconnections use
    // the current session. The cookie is httpOnly and signed: `session.token` alone would be refused.
    createSocket: () => io(serverUrl, { autoConnect: false, withCredentials: true }),
    setConnection: useSocketConnectionStore.getState().setConnection,
  });

  return gameSocketClient;
}
