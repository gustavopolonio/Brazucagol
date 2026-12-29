import { apiClient } from "@/lib/api-client";
import { getGameSocketClient } from "@/lib/game-socket";
import { createGameplayApi } from "@/lib/gameplay-api";
import { createGameplayClient, type GameplayClient } from "@/lib/gameplay-client";

let gameplayClient: GameplayClient | null = null;

/** The only one of the app. `null` outside the browser and when the app runs on mock data. */
export function getGameplayClient(): GameplayClient | null {
  const socketClient = getGameSocketClient();

  if (!socketClient) {
    return null;
  }

  gameplayClient ??= createGameplayClient({ api: createGameplayApi(apiClient), socketClient });

  return gameplayClient;
}
