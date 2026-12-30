import assert from "node:assert/strict";
import { before, beforeEach, mock, test, type Mock } from "node:test";
import { DrizzleQueryError } from "drizzle-orm/errors";
import {
  buildHourLeaderboardRewardProcessedKey,
  buildHourlyLeaderboardKey,
  HOUR_LEADERBOARD_REWARD_LAST_CHECKED_KEY,
  buildSeasonLeaderboardKey,
  buildSeasonLeaderboardRewardProcessedKey,
} from "@/redis/keys/leaderboard";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const FAILING_SEASON_ID = "failing-season";
const HEALTHY_SEASON_IDS = ["first-season", "last-season"];
const ENDED_SEASON_IDS = ["first-season", FAILING_SEASON_ID, "last-season"];
const IN_PROGRESS_SEASON_ID = "in-progress-season";
const SEASON_FIRST_PLACE_COINS = 40000;
const SEASON_SECOND_PLACE_COINS = 30000;
const HOUR_FIRST_PLACE_COINS = 150;
const HOUR_SECOND_PLACE_COINS = 90;
const HOUR_RECORD_COINS = 10000;
const ROUND_RECORD_COINS = 20000;
// The query parameters are left out of the logs
const LOGGED_DATABASE_ERROR =
  "Error: Failed query: update players\nparams: [redacted] | cause: Error: Database is down.";
const LOGGED_REDIS_ERROR = "Error: Redis is down.";

interface FakeDatabase {
  coinsByPlayerId: Record<string, number>;
  paidPeriods: string[];
}

let database: FakeDatabase = { coinsByPlayerId: {}, paidPeriods: [] };
let endedSeasonIds: string[] = [];
let inProgressSeasonId: string | null = null;
let failingPlayerId: string | null = null;
let failingRedisKey: string | null = null;
let olderHourKey: string;
let previousHourKey: string;
let completedHourKeys: string[];
let consoleErrorMock: Mock<typeof console.error>;
let consoleWarnMock: Mock<typeof console.warn>;
let runSeasonRewardsOnce: (currentDate?: Date) => Promise<void>;
let runLeaderboardSnapshotOnce: () => Promise<void>;

const redisValueByKey = new Map<string, string>();
const leaderboardByKey = new Map<string, string[]>();
const refreshSeasonSnapshot = mock.fn(async (_props: { seasonId: string }) => {});
const checkHourRecord = mock.fn(async (_props: { seasonId: string; hourKey: string }) => {});

const fakeRedisClient = {
  exists: async (key: string) => (redisValueByKey.has(key) ? 1 : 0),
  set: async (key: string, value: string, ...options: Array<string | number>) => {
    if (key === failingRedisKey) {
      throw new Error("Redis is down.");
    }

    const previousValue = redisValueByKey.get(key) ?? null;

    if (options.includes("NX") && previousValue !== null) {
      return null;
    }

    redisValueByKey.set(key, value);
    return options.includes("GET") ? previousValue : "OK";
  },
  zrevrange: async (key: string) => leaderboardByKey.get(key) ?? [],
};

// Undoes every change when the callback fails, like a real transaction
const fakeDb = {
  transaction: async (callback: (transaction: object) => Promise<unknown>) => {
    const databaseBeforeTransaction = structuredClone(database);

    try {
      return await callback({});
    } catch (error) {
      database = databaseBeforeTransaction;
      throw error;
    }
  },
};

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  mock.method(console, "log", () => {});
  consoleErrorMock = mock.method(console, "error", () => {});
  consoleWarnMock = mock.method(console, "warn", () => {});

  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", { env: { HOUR_LEADERBOARD_TTL_SECONDS: 7200 } });
  mockModule("../lib/drizzle.ts", { db: fakeDb });
  mockModule("../lib/redis.ts", { redisClient: fakeRedisClient });
  mockModule("../repositories/seasonRepository.ts", {
    listEndedSeasonsWithAllMatchesFinished: async () =>
      endedSeasonIds.map((seasonId) => ({ id: seasonId })),
    getSeasonStartsAtById: async () => null,
  });
  mockModule("../repositories/cupRepository.ts", { listFinishedCups: async () => [] });
  mockModule("../repositories/matchRepository.ts", {
    getInProgressLeagueRound: async () => null,
    getInProgressCupRound: async () => null,
    getInProgressSeasonId: async () => inProgressSeasonId,
  });
  mockModule("../repositories/playerRepository.ts", {
    incrementPlayerCoins: async ({ playerId, amount }: { playerId: string; amount: number }) => {
      if (playerId === failingPlayerId) {
        throw new DrizzleQueryError(
          "update players",
          [amount, playerId],
          new Error("Database is down.")
        );
      }

      const coins = (database.coinsByPlayerId[playerId] ?? 0) + amount;
      database.coinsByPlayerId[playerId] = coins;
      return { id: playerId, coins };
    },
  });
  mockModule("../repositories/playerItemsRepository.ts", {
    upsertPlayerItemQuantityIncrease: async () => {},
  });
  mockModule("../repositories/storeItemsRepository.ts", {
    getStoreItemByTypeAndDurationSeconds: async () => ({ id: "vip-item" }),
  });
  mockModule("../repositories/rewardPayoutsRepository.ts", {
    tryCreateRewardPayout: async ({ type, periodKey }: { type: string; periodKey: string }) => {
      const paidPeriod = `${type} ${periodKey}`;

      if (database.paidPeriods.includes(paidPeriod)) {
        return false;
      }

      database.paidPeriods.push(paidPeriod);
      return true;
    },
  });
  mockModule("../repositories/seasonRecordsRepository.ts", {
    getSeasonRecord: async ({ seasonId }: { seasonId: string }) => ({
      id: seasonId,
      recordValue: 9,
    }),
  });
  mockModule("../repositories/seasonRecordHoldersRepository.ts", {
    listSeasonRecordHoldersByRecordId: async ({ recordId }: { recordId: string }) => [
      { playerId: `${recordId}-record-holder` },
    ],
  });
  mockModule("../services/clubPrizesService.ts", {
    processCupPrizes: async () => {},
    processLeaguePrizes: async () => ({ isPaid: true }),
  });
  mockModule("../services/achievements.ts", {
    evaluateRankAchievements: async () => {},
    unlockAchievementForPlayers: async () => {},
  });
  mockModule("../services/notification.ts", {
    createAndDeliverNotificationsBestEffort: async () => {},
  });
  mockModule("../services/leaderboardService.ts", {
    buildCupLeaderboardRoundId: () => "",
    buildLeagueRoundId: () => "",
    refreshCurrentHourLeaderboardSnapshot: async () => {},
    refreshRoundLeaderboardSnapshot: async () => {},
    refreshSeasonLeaderboardSnapshot: refreshSeasonSnapshot,
    listCompletedHourKeys: () => completedHourKeys,
    checkHourSeasonRecordForHourKey: checkHourRecord,
  });

  const { toZonedHourKey } = await import("@/utils");
  previousHourKey = toZonedHourKey(new Date(NOW.getTime() - 60 * 60 * 1000));
  olderHourKey = toZonedHourKey(new Date(NOW.getTime() - 2 * 60 * 60 * 1000));
  completedHourKeys = [olderHourKey, previousHourKey];

  // The workers start themselves when imported: their first tick finds nothing to process
  const setIntervalMock = mock.method(globalThis, "setInterval", () => undefined);
  ({ runSeasonLeaderboardRewardsWorkerOnce: runSeasonRewardsOnce } =
    await import("@/workers/seasonLeaderboardRewardsWorker"));
  ({ runLeaderboardSnapshotWorkerOnce: runLeaderboardSnapshotOnce } =
    await import("@/workers/leaderboardSnapshotWorker"));
  await new Promise((resolve) => setImmediate(resolve));
  setIntervalMock.mock.restore();
});

beforeEach(() => {
  database = { coinsByPlayerId: {}, paidPeriods: [] };
  endedSeasonIds = ENDED_SEASON_IDS;
  inProgressSeasonId = IN_PROGRESS_SEASON_ID;
  failingPlayerId = null;
  failingRedisKey = null;
  redisValueByKey.clear();
  leaderboardByKey.clear();
  refreshSeasonSnapshot.mock.resetCalls();
  checkHourRecord.mock.resetCalls();
  consoleErrorMock.mock.resetCalls();
  consoleWarnMock.mock.resetCalls();

  for (const seasonId of ENDED_SEASON_IDS) {
    leaderboardByKey.set(buildSeasonLeaderboardKey(seasonId), [
      `${seasonId}-first`,
      "9",
      `${seasonId}-second`,
      "8",
    ]);
  }

  leaderboardByKey.set(buildHourlyLeaderboardKey(previousHourKey), [
    "hour-first",
    "5",
    "hour-second",
    "4",
  ]);
});

function buildPaidSeasonCoins(seasonIds: string[]): Record<string, number> {
  return Object.fromEntries(
    seasonIds.flatMap((seasonId) => [
      [`${seasonId}-first`, SEASON_FIRST_PLACE_COINS],
      [`${seasonId}-second`, SEASON_SECOND_PLACE_COINS],
      [`${seasonId}-record-holder`, HOUR_RECORD_COINS + ROUND_RECORD_COINS],
    ])
  );
}

function getLoggedErrors(): unknown[][] {
  return consoleErrorMock.mock.calls.map((call) => call.arguments);
}

function assertSeasonStepsRan(): void {
  assert.deepEqual(
    refreshSeasonSnapshot.mock.calls.map((call) => call.arguments[0].seasonId),
    [IN_PROGRESS_SEASON_ID]
  );
  assert.deepEqual(
    checkHourRecord.mock.calls.map((call) => call.arguments[0].hourKey),
    completedHourKeys
  );
}

test("a failing season does not stop the others and is paid once on the next run", async () => {
  // The first place is paid before the failure, so the rollback is what avoids paying it twice
  failingPlayerId = `${FAILING_SEASON_ID}-second`;

  await runSeasonRewardsOnce(NOW);

  assert.deepEqual(database.coinsByPlayerId, buildPaidSeasonCoins(HEALTHY_SEASON_IDS));
  assert.deepEqual(getLoggedErrors(), [
    [`Season leaderboard rewards failed seasonId=${FAILING_SEASON_ID}`, LOGGED_DATABASE_ERROR],
  ]);

  failingPlayerId = null;
  await runSeasonRewardsOnce(NOW);
  await runSeasonRewardsOnce(NOW);

  assert.deepEqual(database.coinsByPlayerId, buildPaidSeasonCoins(ENDED_SEASON_IDS));
  assert.equal(consoleErrorMock.mock.callCount(), 1);
});

test("a season that fails after its ranking is paid does not pay the ranking again", async () => {
  failingRedisKey = buildSeasonLeaderboardRewardProcessedKey(FAILING_SEASON_ID);

  await runSeasonRewardsOnce(NOW);

  assert.deepEqual(getLoggedErrors(), [
    [`Season leaderboard rewards failed seasonId=${FAILING_SEASON_ID}`, LOGGED_REDIS_ERROR],
  ]);

  failingRedisKey = null;
  await runSeasonRewardsOnce(NOW);

  assert.deepEqual(database.coinsByPlayerId, buildPaidSeasonCoins(ENDED_SEASON_IDS));
});

test("a failing hour payout does not stop the season steps and is paid once later", async () => {
  failingPlayerId = "hour-second";

  await runLeaderboardSnapshotOnce();

  assertSeasonStepsRan();
  assert.deepEqual(database.coinsByPlayerId, {});
  assert.deepEqual(getLoggedErrors(), [
    [`Hour leaderboard rewards failed hourKey=${previousHourKey}`, LOGGED_DATABASE_ERROR],
  ]);

  failingPlayerId = null;
  await runLeaderboardSnapshotOnce();
  await runLeaderboardSnapshotOnce();

  assert.deepEqual(database.coinsByPlayerId, {
    "hour-first": HOUR_FIRST_PLACE_COINS,
    "hour-second": HOUR_SECOND_PLACE_COINS,
  });
  assert.equal(consoleErrorMock.mock.callCount(), 1);
});

test("an hour that fails after being paid is not paid again", async () => {
  failingRedisKey = buildHourLeaderboardRewardProcessedKey(previousHourKey);

  await runLeaderboardSnapshotOnce();

  assertSeasonStepsRan();
  assert.deepEqual(getLoggedErrors(), [
    [`Hour leaderboard rewards failed hourKey=${previousHourKey}`, LOGGED_REDIS_ERROR],
  ]);

  failingRedisKey = null;
  await runLeaderboardSnapshotOnce();

  assert.deepEqual(database.coinsByPlayerId, {
    "hour-first": HOUR_FIRST_PLACE_COINS,
    "hour-second": HOUR_SECOND_PLACE_COINS,
  });
});

test("an hour missed while the worker was stopped is paid once, before the previous hour", async () => {
  leaderboardByKey.set(buildHourlyLeaderboardKey(olderHourKey), ["hour-first", "7"]);

  await runLeaderboardSnapshotOnce();
  await runLeaderboardSnapshotOnce();

  assert.deepEqual(database.paidPeriods, [`hour ${olderHourKey}`, `hour ${previousHourKey}`]);
  assert.deepEqual(database.coinsByPlayerId, {
    "hour-first": HOUR_FIRST_PLACE_COINS * 2,
    "hour-second": HOUR_SECOND_PLACE_COINS,
  });
  assert.equal(consoleWarnMock.mock.callCount(), 0);
});

test("a missed hour that fails does not stop the previous hour and is paid once later", async () => {
  leaderboardByKey.set(buildHourlyLeaderboardKey(olderHourKey), ["older-hour-first", "7"]);
  failingPlayerId = "older-hour-first";

  await runLeaderboardSnapshotOnce();

  assertSeasonStepsRan();
  assert.deepEqual(database.paidPeriods, [`hour ${previousHourKey}`]);
  assert.deepEqual(getLoggedErrors(), [
    [`Hour leaderboard rewards failed hourKey=${olderHourKey}`, LOGGED_DATABASE_ERROR],
  ]);

  failingPlayerId = null;
  await runLeaderboardSnapshotOnce();
  await runLeaderboardSnapshotOnce();

  assert.deepEqual(database.paidPeriods, [`hour ${previousHourKey}`, `hour ${olderHourKey}`]);
  assert.equal(database.coinsByPlayerId["older-hour-first"], HOUR_FIRST_PLACE_COINS);
});

test("the hours without a ranking are skipped and logged once", async () => {
  // The worker stopped at 05:00 of the same day, so the hours before the older one expired
  const lastCheckedHourKey = "2026031005";
  redisValueByKey.set(HOUR_LEADERBOARD_REWARD_LAST_CHECKED_KEY, lastCheckedHourKey);

  await Promise.all([runLeaderboardSnapshotOnce(), runLeaderboardSnapshotOnce()]);
  await runLeaderboardSnapshotOnce();

  assert.deepEqual(database.paidPeriods, [`hour ${previousHourKey}`]);
  assert.deepEqual(
    consoleWarnMock.mock.calls.map((call) => call.arguments[0]),
    [
      `[leaderboard_reward] skipped hour without ranking (expired or no goals) hourKey=${olderHourKey}`,
      `[leaderboard_reward] skipped hours with expired ranking fromHourKey=${lastCheckedHourKey} beforeHourKey=${olderHourKey}`,
    ]
  );
});
