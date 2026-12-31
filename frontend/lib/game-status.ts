import { apiClient } from "@/lib/api-client";
import { createGameStatusApi } from "@/lib/game-status-api";
import { createGameStatusClient, type GameStatusClient } from "@/lib/game-status-client";
import { SERVER_URL } from "@/lib/server-url";

let gameStatusClient: GameStatusClient | null = null;

/** The only one of the app. `null` outside the browser and when the app runs on mock data. */
export function getGameStatusClient(): GameStatusClient | null {
  if (!SERVER_URL || typeof window === "undefined") {
    return null;
  }

  gameStatusClient ??= createGameStatusClient({ api: createGameStatusApi(apiClient) });

  return gameStatusClient;
}
