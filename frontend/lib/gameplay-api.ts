/**
 * Endpoints of the action bar. The types mirror the backend by hand, like `socket-events.ts`:
 * `GET /players/me/cooldowns` (PR #123), `GET /matches/current` (PR #90) and `GET /players/coins`.
 */
import { ApiError, type createApiClient } from "./api-client.ts";
import type { ManualGoalActionType } from "./socket-events.ts";

const REQUEST_TIMEOUT_MILLISECONDS = 8_000;

/**
 * The server creates the cooldowns when the socket connects. Before that every action answers 0, with
 * `isAutoGoalActive: false`.
 */
export type PlayerCooldowns = {
  isAutoGoalActive: boolean;
  isVipActive: boolean;
  remainingMilliseconds: Record<ManualGoalActionType, number>;
};

/** The match in progress of the player's club or, if there is none, the next one. Only the used fields. */
export type CurrentMatch = {
  id: string;
  round: { endsAt: string; startsAt: string };
  status: "finished" | "in_progress" | "pending";
};

export function createGameplayApi(apiClient: Pick<ReturnType<typeof createApiClient>, "get">) {
  function get<ResponseBody>(path: `/${string}`): Promise<ResponseBody> {
    return apiClient.get<ResponseBody>(path, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS) });
  }

  return {
    getCoins: async (): Promise<number> => (await get<{ coins: number }>("/players/coins")).coins,
    getCooldowns: () => get<PlayerCooldowns>("/players/me/cooldowns"),
    /** `null` when the club has no match, or the player has no club. */
    getCurrentMatch: async (): Promise<CurrentMatch | null> => {
      try {
        return await get<CurrentMatch>("/matches/current");
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }

        throw error;
      }
    },
  };
}

export type GameplayApi = ReturnType<typeof createGameplayApi>;
