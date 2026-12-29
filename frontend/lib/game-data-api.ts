import { apiClient, type createApiClient } from "./api-client.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

/** The most players that `GET /rankings/all-time` returns. */
const ALL_TIME_RANKING_LIMIT = 100;

/** One level of `GET /levels`. The `id` is the number of the level. */
export type Level = {
  iconUrl: string;
  id: number;
  name: string;
  requiredTotalGoals: number;
};

/** One player of `GET /rankings/all-time`. */
export type AllTimeRankingEntry = {
  club: { id: string; logoUrl: string | null; name: string } | null;
  player: { id: string; level: number; name: string };
  position: number;
  totalGoals: number;
};

type LevelsResponse = {
  levels: Level[];
};

type AllTimeRankingResponse = {
  ranking: AllTimeRankingEntry[];
};

/** What was read from the API. Nothing is known about its fields until they are checked. */
export type Unverified<Value> = { [Key in keyof Value]?: unknown } | null | undefined;

export function isDateText(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isLevel(value: unknown): value is Level {
  const level = value as Unverified<Level>;

  return (
    Number.isInteger(level?.id) &&
    typeof level?.name === "string" &&
    typeof level.iconUrl === "string" &&
    Number.isInteger(level.requiredTotalGoals)
  );
}

function isAllTimeRankingEntry(value: unknown): value is AllTimeRankingEntry {
  const entry = value as Unverified<AllTimeRankingEntry>;
  const club = entry?.club as Unverified<NonNullable<AllTimeRankingEntry["club"]>>;
  const player = entry?.player as Unverified<AllTimeRankingEntry["player"]>;

  return (
    Number.isInteger(entry?.position) &&
    Number.isInteger(entry?.totalGoals) &&
    typeof player?.id === "string" &&
    typeof player.name === "string" &&
    Number.isInteger(player.level) &&
    (club === null ||
      (typeof club?.id === "string" &&
        typeof club.name === "string" &&
        (club.logoUrl === null || typeof club.logoUrl === "string")))
  );
}

/**
 * Leaves out the entries that this version of the app cannot read. Throws when there is no list, or when none
 * of its entries can be read: an empty list would tell the player that there is nothing to show.
 */
export function readList<Entry>(list: unknown, isEntry: (value: unknown) => value is Entry): Entry[] {
  if (!Array.isArray(list)) {
    throw new Error("The API answered without the list");
  }

  const entries = list.filter(isEntry);

  if (list.length > 0 && entries.length === 0) {
    throw new Error("The API answered with a list that cannot be read");
  }

  return entries;
}

/** Game data that is the same for every player. These endpoints do not ask for a session. */
export function createGameDataApi(client: ApiClient) {
  return {
    /** From the first level to the last one. */
    async getLevels(signal?: AbortSignal): Promise<Level[]> {
      const response = await client.get<Unverified<LevelsResponse>>("/levels", { signal });

      return readList(response?.levels, isLevel);
    },

    async getAllTimeRanking(signal?: AbortSignal): Promise<AllTimeRankingEntry[]> {
      const response = await client.get<Unverified<AllTimeRankingResponse>>("/rankings/all-time", {
        query: { limit: ALL_TIME_RANKING_LIMIT },
        signal,
      });

      return readList(response?.ranking, isAllTimeRankingEntry);
    },
  };
}

export const gameDataApi = createGameDataApi(apiClient);
