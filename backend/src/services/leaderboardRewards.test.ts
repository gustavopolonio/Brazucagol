// The hour, round, season and season record rewards: who is paid and how much. The guarantee that
// concurrent calls pay once comes from the database, so it is in the integration tests.
import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { FakeRedis } from "@/testSupport/fakeRedis";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const HOUR_IN_SECONDS = 60 * 60;
const HOUR_KEY = "2026031011";
const ROUND_ID = "competition:3";
const SEASON_ID = "season";
const DELETED_PLAYER_ID = "deleted-player";

type Reward = [coins: number, vipHours: number, vipQuantity: number];

const HOUR_REWARDS: Reward[] = [
  [150, 1, 1],
  [90, 0.5, 1],
  [60, 0.25, 1],
];
const ROUND_REWARDS: Reward[] = [
  [2500, 24, 1],
  [1700, 12, 1],
  [1200, 8, 1],
  [1000, 4, 1],
  [800, 4, 1],
  [600, 4, 1],
  [500, 4, 1],
  [400, 4, 1],
  [300, 4, 1],
  [200, 4, 1],
];
const SEASON_REWARDS: Reward[] = [
  [40000, 24, 3],
  [30000, 24, 2],
  [22000, 24, 1],
  [16000, 12, 1],
  [13000, 12, 1],
  [10000, 12, 1],
  [8000, 12, 1],
  [6500, 12, 1],
  [5500, 12, 1],
  [4500, 12, 1],
];

const fakeRedis = new FakeRedis();
const notify = mock.fn(async (_notifications: Array<{ playerId: string }>) => {});
const coinsByPlayerId = new Map<string, number>();
const itemByPlayerId = new Map<string, { itemId: string; quantity: number }>();
const paidPeriods = new Set<string>();
let hasVipItems: boolean;
let recordHolderIds: string[];

const RANKINGS = [
  {
    name: "hour",
    leaderboardKey: `leaderboard:v1:hour:${HOUR_KEY}`,
    payout: `hour ${HOUR_KEY}`,
    rewards: HOUR_REWARDS,
    pay: async () => {
      const service = await import("@/services/hourLeaderboardRewardsService");
      return service.processHourLeaderboardRewards(HOUR_KEY);
    },
  },
  {
    name: "round",
    leaderboardKey: `leaderboard:v1:round:${ROUND_ID}`,
    payout: `round ${ROUND_ID}`,
    rewards: ROUND_REWARDS,
    pay: async () => {
      const service = await import("@/services/roundLeaderboardRewardsService");
      return service.processRoundLeaderboardRewards({ roundId: ROUND_ID });
    },
  },
  {
    name: "season",
    leaderboardKey: `leaderboard:v1:season:${SEASON_ID}`,
    payout: `season_leaderboard ${SEASON_ID}`,
    rewards: SEASON_REWARDS,
    pay: async () => {
      const service = await import("@/services/seasonLeaderboardRewardsService");
      return service.processSeasonLeaderboardRewards(SEASON_ID);
    },
  },
];

before(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
  mockModule("../lib/drizzle.ts", {
    db: { transaction: (runTransaction: (db: object) => Promise<unknown>) => runTransaction({}) },
  });
  mockModule("../lib/redis.ts", { redisClient: fakeRedis });
  mockModule("../repositories/playerRepository.ts", {
    incrementPlayerCoins: async ({ playerId, amount }: { playerId: string; amount: number }) => {
      if (playerId === DELETED_PLAYER_ID) {
        return null;
      }

      const coins = (coinsByPlayerId.get(playerId) ?? 0) + amount;
      coinsByPlayerId.set(playerId, coins);
      return { id: playerId, coins };
    },
  });
  mockModule("../repositories/playerItemsRepository.ts", {
    upsertPlayerItemQuantityIncrease: async (item: {
      playerId: string;
      itemId: string;
      quantityToIncrease: number;
    }) => {
      itemByPlayerId.set(item.playerId, { itemId: item.itemId, quantity: item.quantityToIncrease });
    },
  });
  mockModule("../repositories/rewardPayoutsRepository.ts", {
    tryCreateRewardPayout: async ({ type, periodKey }: { type: string; periodKey: string }) => {
      const isNew = !paidPeriods.has(`${type} ${periodKey}`);
      paidPeriods.add(`${type} ${periodKey}`);
      return isNew;
    },
  });
  mockModule("../repositories/storeItemsRepository.ts", {
    getStoreItemByTypeAndDurationSeconds: async (item: {
      itemType: string;
      durationSeconds: number;
    }) => (hasVipItems ? { id: `${item.itemType}-${item.durationSeconds}` } : null),
  });
  mockModule("../repositories/seasonRecordsRepository.ts", {
    getSeasonRecord: async ({ type }: { type: string }) =>
      recordHolderIds.length > 0 ? { id: `record-${type}`, recordValue: 9 } : null,
  });
  mockModule("../repositories/seasonRecordHoldersRepository.ts", {
    listSeasonRecordHoldersByRecordId: async () =>
      recordHolderIds.map((playerId) => ({ playerId })),
  });
  mockModule("./achievements.ts", {
    evaluateRankAchievements: async () => {},
    unlockAchievementForPlayers: async () => {},
  });
  mockModule("./notification.ts", { createAndDeliverNotificationsBestEffort: notify });
});

beforeEach(() => {
  fakeRedis.clear();
  notify.mock.resetCalls();
  coinsByPlayerId.clear();
  itemByPlayerId.clear();
  paidPeriods.clear();
  hasVipItems = true;
  recordHolderIds = [];
});

// Player ids by goals, best first
async function saveLeaderboard(key: string, goalsByPlayerId: Record<string, number>) {
  for (const [playerId, goals] of Object.entries(goalsByPlayerId)) {
    await fakeRedis.zadd(key, goals, playerId);
  }
}

function assertReward(playerId: string, [coins, vipHours, vipQuantity]: Reward): void {
  assert.equal(coinsByPlayerId.get(playerId), coins, playerId);
  assert.deepEqual(itemByPlayerId.get(playerId), {
    itemId: `vip-${vipHours * HOUR_IN_SECONDS}`,
    quantity: vipQuantity,
  });
}

for (const { name, leaderboardKey, payout, rewards, pay } of RANKINGS) {
  test(`${name}: pays each placement up to ${rewards.length} and nobody after it`, async () => {
    const goalsByPlayerId = Object.fromEntries(
      Array.from({ length: rewards.length + 2 }, (_, index) => [`player-${index + 1}`, 100 - index])
    );
    await saveLeaderboard(leaderboardKey, goalsByPlayerId);

    const result = await pay();

    assert.equal(result.rewardedPlayersCount, rewards.length);
    assert.equal(coinsByPlayerId.size, rewards.length);
    rewards.forEach((reward, index) => assertReward(`player-${index + 1}`, reward));
    assert.deepEqual([...paidPeriods], [payout]);
  });

  test(`${name}: tied players get the same reward and use up the next placements`, async () => {
    await saveLeaderboard(leaderboardKey, { first: 9, second: 9, third: 8, fourth: 7 });

    await pay();

    assertReward("first", rewards[0]);
    assertReward("second", rewards[0]);
    assertReward("third", rewards[2]);
    assert.equal(coinsByPlayerId.has("fourth"), rewards.length > 3);
  });

  test(`${name}: a period already paid pays and notifies nobody`, async () => {
    await saveLeaderboard(leaderboardKey, { first: 9 });
    await pay();
    notify.mock.resetCalls();

    const result = await pay();

    assert.equal(result.rewardedPlayersCount, 0);
    assertReward("first", rewards[0]);
    assert.deepEqual(notify.mock.calls[0].arguments, [[]]);
  });

  test(`${name}: a deleted player keeps the placement but is not paid`, async () => {
    await saveLeaderboard(leaderboardKey, { [DELETED_PLAYER_ID]: 9, second: 8 });

    const result = await pay();

    assert.equal(result.rewardedPlayersCount, 1);
    assertReward("second", rewards[1]);
  });

  test(`${name}: without goals no payout is recorded`, async () => {
    const result = await pay();

    assert.equal(result.rewardedPlayersCount, 0);
    assert.equal(paidPeriods.size, 0);
  });

  test(`${name}: a missing VIP item fails before paying anyone`, async () => {
    hasVipItems = false;
    await saveLeaderboard(leaderboardKey, { first: 9 });

    await assert.rejects(pay(), /VIP reward item not found/);
    assert.equal(coinsByPlayerId.size, 0);
  });
}

test("season records: every holder is paid, once per record", async () => {
  const { processSeasonRecordRewards } = await import("@/services/seasonRecordRewardsService");
  recordHolderIds = ["first", "second", DELETED_PLAYER_ID];

  const result = await processSeasonRecordRewards({ seasonId: SEASON_ID, type: "round_goals" });
  await processSeasonRecordRewards({ seasonId: SEASON_ID, type: "round_goals" });

  assert.equal(result.rewardedPlayersCount, 2);
  assertReward("first", [20000, 24, 2]);
  assertReward("second", [20000, 24, 2]);

  await processSeasonRecordRewards({ seasonId: SEASON_ID, type: "hour_goals" });
  assert.equal(coinsByPlayerId.get("first"), 20000 + 10000);
  assert.deepEqual(
    [...paidPeriods],
    [`season_record ${SEASON_ID}:round_goals`, `season_record ${SEASON_ID}:hour_goals`]
  );
});

test("season records: a season without records pays nobody and stays unpaid", async () => {
  const { processSeasonRecordRewards } = await import("@/services/seasonRecordRewardsService");

  const result = await processSeasonRecordRewards({ seasonId: SEASON_ID, type: "hour_goals" });

  assert.equal(result.isPaid, false);
  assert.equal(paidPeriods.size, 0);
});
