import type { createApiClient } from "./api-client.ts";
import { isMatchStatus, type ApiMatchStatus } from "./competitions-api.ts";
import { isDateText, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

const REQUEST_TIMEOUT_MILLISECONDS = 8_000;

/** `GET /game/status`. The dates are ISO strings, all of them in the clock of the server. */
export type GameStatus = {
  /** The round in progress or, when there is none, the next one. `null` when no other round has a date. */
  round: {
    endsAt: string;
    /** Counts the rounds of every competition of the season. */
    number: number;
    startsAt: string;
    status: ApiMatchStatus;
  } | null;
  /** The one of the round. Without a round, the last one that was played, or `null` before the first one has dates. */
  season: { id: string; name: string } | null;
  serverTime: string;
};

function isGameStatus(value: unknown): value is GameStatus {
  const gameStatus = value as Unverified<GameStatus>;
  const round = gameStatus?.round as Unverified<NonNullable<GameStatus["round"]>>;
  const season = gameStatus?.season as Unverified<NonNullable<GameStatus["season"]>>;

  return (
    isDateText(gameStatus?.serverTime) &&
    (season === null || (typeof season?.id === "string" && typeof season.name === "string")) &&
    (round === null ||
      (Number.isInteger(round?.number) &&
        isMatchStatus(round?.status) &&
        isDateText(round.startsAt) &&
        isDateText(round.endsAt)))
  );
}

export function createGameStatusApi(client: ApiClient) {
  return {
    /** Throws when the answer cannot be read. */
    async getGameStatus(): Promise<GameStatus> {
      const response = await client.get<unknown>("/game/status", {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
      });

      if (!isGameStatus(response)) {
        throw new Error("The API answered with a game status that cannot be read");
      }

      return response;
    },
  };
}

export type GameStatusApi = ReturnType<typeof createGameStatusApi>;
