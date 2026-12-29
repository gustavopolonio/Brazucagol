import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { FakeRedis } from "@/testSupport/fakeRedis";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const NOW_MILLISECONDS = Date.parse("2026-03-10T15:30:00.000Z");
const PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const MATCH_ID = "22222222-2222-4222-8222-222222222222";
const HOME_CLUB_ID = "33333333-3333-4333-8333-333333333333";
const ONLINE_PLAYERS_KEY = "gameplay:v1:online_players";
const SCHEDULE_KEY = "auto_goal:v1:schedule";
const SCORED_CHANNEL = "auto_goal:v1:scored_channel";
const CLAIM_KEY = `auto_goal:v1:claim:${PLAYER_ID}`;
const NO_GOALS = { autoGoal: 0, penaltyGoal: 0, freeKickGoal: 0, trailGoal: 0 };

const fakeRedis = new FakeRedis();
const updateLeaderboards = mock.fn(async () => {});
let autoGoals: number;
let vipExpiresAt: Date | null;
let playerClubId: string | null;
let hasMatchInProgress: boolean;
let isDatabaseFailing: boolean;
let runDuringGoal: () => Promise<void>;
let runAutoGoalWorkerOnce: () => Promise<void>;

function buildMatch() {
  return {
    id: MATCH_ID,
    status: "in_progress",
    homeGoals: autoGoals,
    awayGoals: 0,
    clubHomeId: HOME_CLUB_ID,
    clubAwayId: "away-club",
    type: "league",
  };
}

before(async () => {
  mockModule("../env/index.ts", {
    env: {
      COOLDOWN_STANDARD_SECONDS: 600,
      COOLDOWN_VIP_SECONDS: 300,
      ONLINE_WINDOW_MS: 60_000,
      AUTO_GOAL_WORKER_INTERVAL_MS: 2_000,
      AUTO_GOAL_RETRY_DELAY_MS: 10_000,
      AUTO_GOAL_NO_MATCH_RETRY_DELAY_MS: 30_000,
    },
  });
  mockModule("../lib/drizzle.ts", {
    db: { transaction: (runTransaction: (db: object) => Promise<unknown>) => runTransaction({}) },
  });
  mockModule("../lib/redis.ts", { redisClient: fakeRedis });
  mockModule("../repositories/clubMembersRepository.ts", {
    getPlayerClubMembership: async () => (playerClubId ? { clubId: playerClubId } : null),
  });
  mockModule("../repositories/matchRepository.ts", {
    getInProgressMatchByClubIdForUpdate: async () => (hasMatchInProgress ? buildMatch() : null),
    incrementMatchGoals: async () => buildMatch(),
  });
  mockModule("../repositories/playerRoundStatsRepository.ts", {
    ensurePlayerRoundStatsExists: async () => {},
    incrementPlayerRoundStatsColumns: async ({ columnNames }: { columnNames: string[] }) => {
      if (isDatabaseFailing) {
        throw new Error("Database is down.");
      }

      assert.deepEqual(columnNames, ["autoGoalAttempts", "autoGoal"]);
      autoGoals += 1;
      await runDuringGoal();
      return { ...NO_GOALS, autoGoal: autoGoals };
    },
  });
  mockModule("../repositories/playerRepository.ts", {
    getPlayerById: async () => ({ id: PLAYER_ID, level: 1, vipExpiresAt }),
    updatePlayerLevel: async () => {},
  });
  mockModule("../repositories/levelsRepository.ts", {
    getLevelForTotalGoals: async () => ({ id: 1, requiredTotalGoals: 0 }),
  });
  mockModule("../repositories/playerTotalStatsRepository.ts", {
    getPlayerTotalStats: async () => NO_GOALS,
  });
  mockModule("../services/cup/squad.ts", { doesGoalCountForClub: async () => true });
  mockModule("../services/leaderboardService.ts", {
    updateLeaderboardsForMatchGoal: updateLeaderboards,
  });
  mockModule("../services/achievements.ts", { evaluateGoalAchievements: async () => {} });
  mockModule("../services/matchScore.ts", { publishMatchScoreUpdated: async () => {} });

  // The worker starts itself when imported: its first tick finds an empty schedule
  const setIntervalMock = mock.method(globalThis, "setInterval", () => undefined);
  ({ runAutoGoalWorkerOnce } = await import("@/workers/autoGoalWorker"));
  setIntervalMock.mock.restore();
});

beforeEach(async () => {
  mock.timers.enable({ apis: ["Date"], now: NOW_MILLISECONDS });
  fakeRedis.clear();
  updateLeaderboards.mock.resetCalls();
  autoGoals = 0;
  vipExpiresAt = null;
  playerClubId = HOME_CLUB_ID;
  hasMatchInProgress = true;
  isDatabaseFailing = false;
  runDuringGoal = async () => {};
  await fakeRedis.zadd(ONLINE_PLAYERS_KEY, NOW_MILLISECONDS, PLAYER_ID);
  await fakeRedis.zadd(SCHEDULE_KEY, NOW_MILLISECONDS, PLAYER_ID);
});

afterEach(() => {
  mock.timers.reset();
});

async function assertNextAutoGoal(expectedTimestamp: number | null): Promise<void> {
  const score = await fakeRedis.zscore(SCHEDULE_KEY, PLAYER_ID);
  assert.equal(score, expectedTimestamp === null ? null : String(expectedTimestamp));
}

test("a due online player always scores and is scheduled for one cooldown later", async () => {
  await runAutoGoalWorkerOnce();
  await runAutoGoalWorkerOnce();

  assert.equal(autoGoals, 1);
  assert.equal(updateLeaderboards.mock.callCount(), 1);
  await assertNextAutoGoal(NOW_MILLISECONDS + 600_000);
  assert.equal(await fakeRedis.exists(CLAIM_KEY), 0);
  assert.deepEqual(fakeRedis.publishedMessages, [
    {
      channel: SCORED_CHANNEL,
      payload: {
        status: "scored",
        matchId: MATCH_ID,
        playerId: PLAYER_ID,
        actionType: "auto",
        homeGoals: 1,
        awayGoals: 0,
        playerLevel: 1,
        effectiveTotalGoals: 1,
      },
    },
  ]);
});

test("a VIP player is scheduled for 5 minutes later", async () => {
  vipExpiresAt = new Date(NOW_MILLISECONDS + 1);

  await runAutoGoalWorkerOnce();

  await assertNextAutoGoal(NOW_MILLISECONDS + 300_000);
});

test("a player who is not due yet does not score", async () => {
  await fakeRedis.zadd(SCHEDULE_KEY, NOW_MILLISECONDS + 1, PLAYER_ID);

  await runAutoGoalWorkerOnce();

  assert.equal(autoGoals, 0);
  await assertNextAutoGoal(NOW_MILLISECONDS + 1);
});

test("an offline player does not score and leaves the schedule", async () => {
  await fakeRedis.zadd(ONLINE_PLAYERS_KEY, NOW_MILLISECONDS - 60_001, PLAYER_ID);

  await runAutoGoalWorkerOnce();

  assert.equal(autoGoals, 0);
  await assertNextAutoGoal(null);
});

test("a player without a club leaves the schedule", async () => {
  playerClubId = null;

  await runAutoGoalWorkerOnce();

  assert.equal(autoGoals, 0);
  await assertNextAutoGoal(null);
});

test("without a match in progress the player is tried again 30 seconds later", async () => {
  hasMatchInProgress = false;

  await runAutoGoalWorkerOnce();

  assert.equal(autoGoals, 0);
  await assertNextAutoGoal(NOW_MILLISECONDS + 30_000);
});

test("a database failure is tried again 10 seconds later", async (testContext) => {
  testContext.mock.method(console, "error", () => {});
  isDatabaseFailing = true;

  await runAutoGoalWorkerOnce();

  await assertNextAutoGoal(NOW_MILLISECONDS + 10_000);
  assert.deepEqual(fakeRedis.publishedMessages, []);
  assert.equal(await fakeRedis.exists(CLAIM_KEY), 0);
});

test("a player being processed by another worker is skipped", async () => {
  await fakeRedis.set(CLAIM_KEY, "another-worker", "EX", 120);

  await runAutoGoalWorkerOnce();

  assert.equal(autoGoals, 0);
  assert.equal(await fakeRedis.get(CLAIM_KEY), "another-worker");
});

test("a player who logs out while the goal is saved is not scheduled again", async () => {
  runDuringGoal = async () => {
    await fakeRedis.zrem(ONLINE_PLAYERS_KEY, PLAYER_ID);
    await fakeRedis.zrem(SCHEDULE_KEY, PLAYER_ID);
  };

  await runAutoGoalWorkerOnce();

  assert.equal(autoGoals, 1);
  await assertNextAutoGoal(null);
});
