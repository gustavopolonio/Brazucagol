import { apiClient, type createApiClient } from "./api-client.ts";
import { isDateText, readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

/** One achievement of `GET /achievements`. */
export type PlayerAchievement = {
  code: string;
  description: string;
  /** A name, not an address. */
  iconKey: string;
  isUnlocked: boolean;
  name: string;
  unlockedAt: string | null;
};

type AchievementsResponse = {
  achievements: PlayerAchievement[];
};

export function isPlayerAchievement(value: unknown): value is PlayerAchievement {
  const achievement = value as Unverified<PlayerAchievement>;

  return (
    typeof achievement?.code === "string" &&
    typeof achievement.name === "string" &&
    typeof achievement.description === "string" &&
    typeof achievement.iconKey === "string" &&
    typeof achievement.isUnlocked === "boolean" &&
    (achievement.unlockedAt === null || isDateText(achievement.unlockedAt))
  );
}

export function createAchievementsApi(client: ApiClient) {
  return {
    /** Every achievement of the game, in the order of the server, with the ones that the logged in player has. */
    async getAchievements(signal?: AbortSignal): Promise<PlayerAchievement[]> {
      const response = await client.get<Unverified<AchievementsResponse>>("/achievements", { signal });

      return readList(response?.achievements, isPlayerAchievement);
    },
  };
}

export const achievementsApi = createAchievementsApi(apiClient);
