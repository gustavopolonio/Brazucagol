import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { FakeRedis } from "@/testSupport/fakeRedis";
import { createModuleMocker } from "@/testSupport/mockModule";
import type { GoalActionType } from "@/types/goal.types";

const mockModule = createModuleMocker(import.meta.url);
const NOW_MILLISECONDS = Date.parse("2026-03-10T15:30:00.000Z");
const PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const MATCH_ID = "22222222-2222-4222-8222-222222222222";
const HOME_CLUB_ID = "33333333-3333-4333-8333-333333333333";
const AWAY_CLUB_ID = "44444444-4444-4444-8444-444444444444";
const ONLINE_PLAYERS_KEY = "gameplay:v1:online_players";
const PENALTY_KEY = `cooldown:v1:penalty:${PLAYER_ID}`;

const MANUAL_ACTIONS = [
  { actionType: "penalty", probability: 0.8, coins: 10, column: "penalty" },
  { actionType: "free_kick", probability: 0.5, coins: 15, column: "freeKick" },
  { actionType: "trail", probability: 0.3, coins: 25, column: "trail" },
] as const;

const NO_GOALS = { autoGoal: 0, penaltyGoal: 0, freeKickGoal: 0, trailGoal: 0 };

interface FakeState {
  matchStatus: "pending" | "in_progress" | "finished";
  playerClubId: string | null;
  vipExpiresAt: Date | null;
  playerLevel: number;
  playerCoins: number;
  homeGoals: number;
  awayGoals: number;
  roundStats: Record<string, number>;
  totalStats: typeof NO_GOALS;
  isDatabaseFailing: boolean;
}

const fakeRedis = new FakeRedis();
const updateLeaderboards = mock.fn(async (_goal: { playerId: string; matchId: string }) => {});
const publishScore = mock.fn(async (_matchId: string) => {});
let state: FakeState;
let attemptGoalAction: (typeof import("@/services/goalScoringService"))["attemptGoalAction"];

function buildMatch() {
  return {
    id: MATCH_ID,
    status: state.matchStatus,
    homeGoals: state.homeGoals,
    awayGoals: state.awayGoals,
    clubHomeId: HOME_CLUB_ID,
    clubAwayId: AWAY_CLUB_ID,
    type: "league",
  };
}

before(async () => {
  mockModule("../env/index.ts", {
    env: {
      COOLDOWN_STANDARD_SECONDS: 600,
      COOLDOWN_VIP_SECONDS: 300,
      ONLINE_WINDOW_MS: 60_000,
      GOAL_PROBABILITY_PENALTY: 0.8,
      GOAL_PROBABILITY_FREE_KICK: 0.5,
      GOAL_PROBABILITY_TRAIL: 0.3,
    },
  });
  mockModule("../lib/drizzle.ts", {
    db: { transaction: (runTransaction: (db: object) => Promise<unknown>) => runTransaction({}) },
  });
  mockModule("../lib/redis.ts", { redisClient: fakeRedis });
  mockModule("../repositories/clubMembersRepository.ts", {
    getPlayerClubMembership: async () =>
      state.playerClubId ? { clubId: state.playerClubId } : null,
  });
  mockModule("../repositories/levelsRepository.ts", {
    getLevelForTotalGoals: async ({ totalGoals }: { totalGoals: number }) =>
      totalGoals >= 50 ? { id: 2, requiredTotalGoals: 50 } : { id: 1, requiredTotalGoals: 0 },
  });
  mockModule("../repositories/matchRepository.ts", {
    getMatchByIdForUpdate: async ({ matchId }: { matchId: string }) =>
      matchId === MATCH_ID ? buildMatch() : null,
    incrementMatchGoals: async ({ scoringSide }: { scoringSide: "home" | "away" }) => {
      state[scoringSide === "home" ? "homeGoals" : "awayGoals"] += 1;
      return buildMatch();
    },
  });
  mockModule("../repositories/playerRepository.ts", {
    getPlayerById: async () => ({
      id: PLAYER_ID,
      level: state.playerLevel,
      vipExpiresAt: state.vipExpiresAt,
    }),
    incrementPlayerCoins: async ({ amount }: { amount: number }) => {
      state.playerCoins += amount;
      return { id: PLAYER_ID, coins: state.playerCoins };
    },
    updatePlayerLevel: async ({ level }: { level: number }) => {
      state.playerLevel = level;
    },
  });
  mockModule("../repositories/playerRoundStatsRepository.ts", {
    ensurePlayerRoundStatsExists: async () => {},
    incrementPlayerRoundStatsColumns: async ({ columnNames }: { columnNames: string[] }) => {
      if (state.isDatabaseFailing) {
        throw new Error("Database is down.");
      }

      for (const columnName of columnNames) {
        state.roundStats[columnName] = (state.roundStats[columnName] ?? 0) + 1;
      }

      return { ...NO_GOALS, ...state.roundStats };
    },
  });
  mockModule("../repositories/playerTotalStatsRepository.ts", {
    getPlayerTotalStats: async () => state.totalStats,
  });
  mockModule("./cup/squad.ts", { doesGoalCountForClub: async () => true });
  mockModule("./leaderboardService.ts", { updateLeaderboardsForMatchGoal: updateLeaderboards });
  mockModule("./achievements.ts", { evaluateGoalAchievements: async () => {} });
  mockModule("./matchScore.ts", { publishMatchScoreUpdated: publishScore });

  ({ attemptGoalAction } = await import("@/services/goalScoringService"));
});

beforeEach(async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW_MILLISECONDS });
  fakeRedis.clear();
  await fakeRedis.zadd(ONLINE_PLAYERS_KEY, NOW_MILLISECONDS, PLAYER_ID);
  updateLeaderboards.mock.resetCalls();
  publishScore.mock.resetCalls();
  state = {
    matchStatus: "in_progress",
    playerClubId: HOME_CLUB_ID,
    vipExpiresAt: null,
    playerLevel: 1,
    playerCoins: 0,
    homeGoals: 0,
    awayGoals: 0,
    roundStats: {},
    totalStats: NO_GOALS,
    isDatabaseFailing: false,
  };
});

afterEach(() => {
  mock.timers.reset();
});

function kick(actionType: GoalActionType = "penalty") {
  return attemptGoalAction({ playerId: PLAYER_ID, matchId: MATCH_ID, actionType });
}

function assertNothingChanged() {
  assert.deepEqual(state.roundStats, {});
  assert.deepEqual([state.homeGoals, state.awayGoals, state.playerCoins], [0, 0, 0]);
  assert.equal(updateLeaderboards.mock.callCount(), 0);
  assert.equal(publishScore.mock.callCount(), 0);
}

for (const { actionType, probability, coins, column } of MANUAL_ACTIONS) {
  test(`${actionType}: scores below its probability and pays ${coins} coins`, async (testContext) => {
    testContext.mock.method(Math, "random", () => probability - 0.001);

    const result = await kick(actionType);

    assert.deepEqual(result, {
      status: "scored",
      matchId: MATCH_ID,
      playerId: PLAYER_ID,
      actionType,
      homeGoals: 1,
      awayGoals: 0,
      playerLevel: 1,
      effectiveTotalGoals: 1,
    });
    assert.deepEqual(state.roundStats, { [`${column}Attempts`]: 1, [`${column}Goal`]: 1 });
    assert.equal(state.playerCoins, coins);
    assert.equal(await fakeRedis.ttl(`cooldown:v1:${actionType}:${PLAYER_ID}`), 600);
    assert.deepEqual(updateLeaderboards.mock.calls[0].arguments, [
      { playerId: PLAYER_ID, matchId: MATCH_ID },
    ]);
    assert.deepEqual(publishScore.mock.calls[0].arguments, [MATCH_ID]);
  });

  test(`${actionType}: misses at its probability, counting only the attempt`, async (testContext) => {
    testContext.mock.method(Math, "random", () => probability);

    const result = await kick(actionType);

    assert.equal(result.status, "missed");
    assert.deepEqual(state.roundStats, { [`${column}Attempts`]: 1 });
    assert.deepEqual([state.homeGoals, state.playerCoins], [0, 0]);
    assert.equal(updateLeaderboards.mock.callCount(), 0);
    assert.equal(await fakeRedis.ttl(`cooldown:v1:${actionType}:${PLAYER_ID}`), 600);
  });
}

test("the same action waits for the cooldown and the others do not", async (testContext) => {
  testContext.mock.method(Math, "random", () => 0);
  await kick("penalty");

  mock.timers.setTime(NOW_MILLISECONDS + 50_000);
  assert.deepEqual(await kick("penalty"), { status: "cooldown", ttlRemainingSeconds: 550 });
  assert.equal((await kick("trail")).status, "scored");
  assert.equal(state.homeGoals, 2);

  mock.timers.setTime(NOW_MILLISECONDS + 600_000);
  await fakeRedis.zadd(ONLINE_PLAYERS_KEY, NOW_MILLISECONDS + 600_000, PLAYER_ID);
  assert.equal((await kick("penalty")).status, "scored");
});

test("a VIP player waits 5 minutes", async () => {
  state.vipExpiresAt = new Date(NOW_MILLISECONDS + 1);

  await kick();

  assert.equal(await fakeRedis.ttl(PENALTY_KEY), 300);
});

test("an offline player cannot kick and loses the presence", async () => {
  await fakeRedis.zadd(ONLINE_PLAYERS_KEY, NOW_MILLISECONDS - 60_001, PLAYER_ID);

  assert.deepEqual(await kick(), { status: "offline" });

  assertNothingChanged();
  assert.equal(await fakeRedis.zscore(ONLINE_PLAYERS_KEY, PLAYER_ID), null);
  assert.equal(await fakeRedis.exists(PENALTY_KEY), 0);
});

test("a match that is not in progress does not start the cooldown", async () => {
  for (const matchStatus of ["pending", "finished"] as const) {
    state.matchStatus = matchStatus;
    assert.deepEqual(await kick(), { status: "match_not_in_progress" });
  }

  assertNothingChanged();
  assert.equal(await fakeRedis.exists(PENALTY_KEY), 0);
});

test("a player of another club, or without a club, cannot kick", async () => {
  for (const playerClubId of ["another-club", null]) {
    state.playerClubId = playerClubId;
    await assert.rejects(kick(), /does not belong to a/);
  }

  assertNothingChanged();
  assert.equal(await fakeRedis.exists(PENALTY_KEY), 0);
});

test("no goal is counted when Redis cannot save the cooldown", async (testContext) => {
  testContext.mock.method(console, "error", () => {});
  testContext.mock.method(fakeRedis, "set", async () => {
    throw new Error("Redis is down.");
  });

  assert.deepEqual(await kick(), { status: "cooldown_unavailable" });
  assertNothingChanged();
});

test("a database failure gives the action back", async () => {
  state.isDatabaseFailing = true;

  await assert.rejects(kick(), /Database is down/);

  assert.equal(await fakeRedis.exists(PENALTY_KEY), 0);
  assertNothingChanged();
});

test("the level follows the goals of the finished matches plus the current one", async (testContext) => {
  testContext.mock.method(Math, "random", () => 0);
  state.totalStats = { autoGoal: 40, penaltyGoal: 4, freeKickGoal: 3, trailGoal: 1 };

  const firstResult = await kick("penalty");
  assert.ok(firstResult.status === "scored");
  assert.deepEqual([firstResult.effectiveTotalGoals, firstResult.playerLevel], [49, 1]);

  const secondResult = await kick("trail");
  assert.ok(secondResult.status === "scored");
  assert.deepEqual([secondResult.effectiveTotalGoals, secondResult.playerLevel], [50, 2]);
  assert.equal(state.playerLevel, 2);
});

test("the level never goes down", async () => {
  state.playerLevel = 5;

  const result = await kick();

  assert.ok(result.status === "scored" || result.status === "missed");
  assert.equal(result.playerLevel, 5);
  assert.equal(state.playerLevel, 5);
});

test("auto goals are refused: only the worker scores them", async () => {
  await assert.rejects(kick("auto"), /auto-goal worker/);
  assertNothingChanged();
});
