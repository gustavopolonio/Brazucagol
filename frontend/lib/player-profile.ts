import { apiClient } from "@/lib/api-client";
import { getGameSocketClient } from "@/lib/game-socket";
import { createPlayerProfileApi } from "@/lib/player-profile-api";
import { createPlayerProfileClient, type PlayerProfileClient } from "@/lib/player-profile-client";

let playerProfileClient: PlayerProfileClient | null = null;

/** The only one of the app. `null` outside the browser and when the app runs on mock data. */
export function getPlayerProfileClient(): PlayerProfileClient | null {
  const socketClient = getGameSocketClient();

  if (!socketClient) {
    return null;
  }

  playerProfileClient ??= createPlayerProfileClient({ api: createPlayerProfileApi(apiClient), socketClient });

  return playerProfileClient;
}
