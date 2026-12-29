import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import { LEADERBOARD_CACHE_HOUR_KEY } from "@/redis/keys/leaderboard";
import type { LeaderboardPlayerRow } from "@/repositories/leaderboardRepository";

const PLAYER_WITH_CLUB_ID = "11111111-1111-4111-8111-111111111111";
const PLAYER_WITHOUT_CLUB_ID = "22222222-2222-4222-8222-222222222222";
const DELETED_PLAYER_ID = "33333333-3333-4333-8333-333333333333";
const CLUB_ID = "44444444-4444-4444-8444-444444444444";
const SEASON_ID = "55555555-5555-4555-8555-555555555555";
const ROUND_ID = "66666666-6666-4666-8666-666666666666:3";

const PLAYER_WITH_CLUB_ROW: LeaderboardPlayerRow = {
  playerId: PLAYER_WITH_CLUB_ID,
  playerName: "Canhotinha10",
  clubId: CLUB_ID,
  clubName: "Cruzeiro",
  clubLogoUrl: "https://example.com/cruzeiro.png",
};
const PLAYER_WITHOUT_CLUB_ROW: LeaderboardPlayerRow = {
  playerId: PLAYER_WITHOUT_CLUB_ID,
  playerName: "ReiDoDrible",
  clubId: null,
  clubName: null,
  clubLogoUrl: null,
};
const NO_CLUB = { clubId: null, clubName: null, clubLogoUrl: null };

let leaderboardService: typeof import("@/services/leaderboardService");
let rawLeaderboardEntries: string[];
let playerRows: LeaderboardPlayerRow[];
let isDatabaseDown: boolean;
const cachedValueByKey = new Map<string, string>();
const leaderboardReads: unknown[][] = [];
const playerQueries: string[][] = [];

// Only these commands exist, so touching a sorted set in any other way fails the refresh
const fakeRedisClient = {
  zrevrange: async (...commandArguments: unknown[]) => {
    leaderboardReads.push(commandArguments);
    return rawLeaderboardEntries;
  },
  get: async (key: string) => cachedValueByKey.get(key) ?? null,
  set: async (key: string, value: string) => {
    cachedValueByKey.set(key, value);
    return "OK";
  },
};

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", { env: { HOUR_LEADERBOARD_TTL_SECONDS: 7200 } });
  mockModule("../lib/drizzle.ts", { db: {} });
  mockModule("../lib/redis.ts", { redisClient: fakeRedisClient });

  const leaderboardRepository = await import("@/repositories/leaderboardRepository");
  mockModule("../repositories/leaderboardRepository.ts", {
    ...leaderboardRepository,
    listLeaderboardPlayersByIds: async ({ playerIds }: { playerIds: string[] }) => {
      playerQueries.push(playerIds);

      if (isDatabaseDown) {
        throw new Error("Database is down.");
      }

      return playerRows;
    },
  });

  leaderboardService = await import("@/services/leaderboardService");
});

beforeEach(() => {
  rawLeaderboardEntries = [];
  playerRows = [];
  isDatabaseDown = false;
  cachedValueByKey.clear();
  leaderboardReads.length = 0;
  playerQueries.length = 0;
});

test("hour, season and round snapshots include the player name and club", async () => {
  rawLeaderboardEntries = [PLAYER_WITH_CLUB_ID, "7"];
  playerRows = [PLAYER_WITH_CLUB_ROW];
  const expectedSnapshot = [{ ...PLAYER_WITH_CLUB_ROW, goals: 7 }];

  await leaderboardService.refreshCurrentHourLeaderboardSnapshot();
  await leaderboardService.refreshSeasonLeaderboardSnapshot({ seasonId: SEASON_ID });
  await leaderboardService.refreshRoundLeaderboardSnapshot({ roundId: ROUND_ID });

  assert.deepEqual(await leaderboardService.getCurrentHourLeaderboardSnapshot(), expectedSnapshot);
  assert.deepEqual(
    await leaderboardService.getCurrentSeasonLeaderboardSnapshot(),
    expectedSnapshot
  );
  assert.deepEqual(
    await leaderboardService.getRoundLeaderboardSnapshot(ROUND_ID),
    expectedSnapshot
  );
});

test("players without a club and deleted players keep their place, with one query", async () => {
  rawLeaderboardEntries = [
    DELETED_PLAYER_ID,
    "9",
    PLAYER_WITHOUT_CLUB_ID,
    "8",
    PLAYER_WITH_CLUB_ID,
    "7",
  ];
  // The query does not return deleted players nor keep the ranking order
  playerRows = [PLAYER_WITH_CLUB_ROW, PLAYER_WITHOUT_CLUB_ROW];

  await leaderboardService.refreshCurrentHourLeaderboardSnapshot();

  assert.deepEqual(await leaderboardService.getCurrentHourLeaderboardSnapshot(), [
    { playerId: DELETED_PLAYER_ID, goals: 9, playerName: DELETED_PLAYER_NAME, ...NO_CLUB },
    { playerId: PLAYER_WITHOUT_CLUB_ID, goals: 8, playerName: "ReiDoDrible", ...NO_CLUB },
    { ...PLAYER_WITH_CLUB_ROW, goals: 7 },
  ]);
  assert.deepEqual(playerQueries, [
    [DELETED_PLAYER_ID, PLAYER_WITHOUT_CLUB_ID, PLAYER_WITH_CLUB_ID],
  ]);
  assert.deepEqual(
    leaderboardReads.map((commandArguments) => commandArguments.slice(1)),
    [[0, 9, "WITHSCORES"]]
  );
});

test("an empty leaderboard is an empty snapshot, without querying players", async () => {
  await leaderboardService.refreshCurrentHourLeaderboardSnapshot();

  assert.deepEqual(await leaderboardService.getCurrentHourLeaderboardSnapshot(), []);
  assert.deepEqual(playerQueries, []);
});

test("snapshots cached without the player fields are still read", async () => {
  const oldSnapshot = [{ playerId: PLAYER_WITH_CLUB_ID, goals: 7 }];
  cachedValueByKey.set(LEADERBOARD_CACHE_HOUR_KEY, JSON.stringify(oldSnapshot));

  assert.deepEqual(await leaderboardService.getCurrentHourLeaderboardSnapshot(), oldSnapshot);
});

test("a database failure keeps the last snapshot", async (testContext) => {
  testContext.mock.method(console, "error", () => {});
  rawLeaderboardEntries = [PLAYER_WITH_CLUB_ID, "7"];
  playerRows = [PLAYER_WITH_CLUB_ROW];
  await leaderboardService.refreshCurrentHourLeaderboardSnapshot();

  rawLeaderboardEntries = [PLAYER_WITH_CLUB_ID, "8"];
  isDatabaseDown = true;
  await leaderboardService.refreshCurrentHourLeaderboardSnapshot();

  assert.deepEqual(await leaderboardService.getCurrentHourLeaderboardSnapshot(), [
    { ...PLAYER_WITH_CLUB_ROW, goals: 7 },
  ]);
});

test("only the completed hours of the season that may still be in Redis are listed", () => {
  const currentDate = new Date("2026-03-10T15:30:00.000Z"); // 12:30 in São Paulo
  const listHours = (startedAt: Date | null) =>
    leaderboardService.listCompletedHourKeys({ currentDate, startedAt });

  assert.deepEqual(listHours(null), ["2026031010", "2026031011"]);
  assert.deepEqual(listHours(new Date("2026-03-10T14:00:00.000Z")), ["2026031011"]);
  assert.deepEqual(listHours(currentDate), []);
});
