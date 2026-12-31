import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import type { StoredCupRules } from "@/config/cupRules";
import type { FinalizableMatch } from "@/repositories/matchFinalizationRepository";
import type { Transaction } from "@/lib/drizzle";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const HOUR_IN_SECONDS = 60 * 60;
const DELETED_CLUB_ID = "deleted-club";
const SEASON_ID = "season";
const TRANSACTION = {} as Transaction;
const LEAGUE_MATCH = {
  id: "match",
  type: "league",
  clubHomeId: "home",
  clubAwayId: "away",
} as FinalizableMatch;

interface ClubReward {
  coins: number;
  vipHours: number;
  vipQuantity: number;
}

const rewardByClubId = new Map<string, ClubReward>();
const paidPeriods = new Set<string>();
const notify = mock.fn(async (_notifications: Array<{ playerId: string }>) => {});
let storedCupRules: StoredCupRules | null; // null = an old cup, from before the rules were stored
let failingClubId: string | null;
let finalStandings: Array<{ clubId: string; divisionNumber: number }>;
let clubPrizesService: typeof import("@/services/clubPrizesService");

before(async () => {
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
  mockModule("../lib/drizzle.ts", {
    db: {
      transaction: (runTransaction: (db: object) => Promise<unknown>) =>
        runTransaction(TRANSACTION),
    },
  });
  mockModule("../repositories/clubRepository.ts", {
    incrementClubCoins: async ({ clubId, amount }: { clubId: string; amount: number }) => {
      if (clubId === failingClubId) {
        throw new Error("Database is down.");
      }

      if (clubId === DELETED_CLUB_ID) {
        return null;
      }

      rewardByClubId.set(clubId, { coins: amount, vipHours: 0, vipQuantity: 0 });
      return { id: clubId, coins: amount };
    },
  });
  mockModule("../repositories/clubItemsRepository.ts", {
    upsertClubItemQuantityIncrease: async (item: {
      clubId: string;
      itemId: string;
      quantityToIncrease: number;
      expiry: object;
    }) => {
      assert.deepEqual(item.expiry, { expiresAt: null, expiresAfterSeasonId: SEASON_ID });
      const reward = rewardByClubId.get(item.clubId);
      reward.vipHours = Number(item.itemId) / HOUR_IN_SECONDS;
      reward.vipQuantity = item.quantityToIncrease;
    },
  });
  mockModule("../repositories/clubMembersRepository.ts", {
    listActiveClubMembersByRoles: async ({ clubIds }: { clubIds: string[] }) =>
      clubIds.map((clubId) => ({ clubId, playerId: `president-${clubId}` })),
  });
  mockModule("../repositories/cupRepository.ts", {
    getStoredCupRulesForPayout: async () => storedCupRules,
    listFinishedCups: async () => [],
  });
  mockModule("../repositories/leagueStandingsRepository.ts", {
    listLeagueFinalStandings: async () => finalStandings,
  });
  mockModule("../repositories/rewardPayoutsRepository.ts", {
    hasRewardPayout: async ({ type, periodKey }: { type: string; periodKey: string }) =>
      paidPeriods.has(`${type} ${periodKey}`),
    tryCreateRewardPayout: async ({ type, periodKey }: { type: string; periodKey: string }) => {
      const isNew = !paidPeriods.has(`${type} ${periodKey}`);
      paidPeriods.add(`${type} ${periodKey}`);
      return isNew;
    },
  });
  mockModule("../repositories/seasonRepository.ts", {
    getSeasonById: async () => null, // Imported by the cup service, never called here
    getSeasonIdByCompetitionId: async () => SEASON_ID,
    getSeasonCompetitionsBySeasonId: async () => [
      { id: "league", type: "league" },
      { id: "cup", type: "cup" },
    ],
  });
  mockModule("../repositories/storeItemsRepository.ts", {
    getStoreItemByTypeAndDurationSeconds: async (item: { durationSeconds: number }) => ({
      id: String(item.durationSeconds),
    }),
  });
  mockModule("./clubEconomy.ts", { CLUB_VIP_MANAGER_ROLES: ["president", "vice_president"] });
  mockModule("./notification.ts", { createAndDeliverNotificationsBestEffort: notify });

  clubPrizesService = await import("@/services/clubPrizesService");
});

beforeEach(() => {
  rewardByClubId.clear();
  paidPeriods.clear();
  notify.mock.resetCalls();
  storedCupRules = null;
  failingClubId = null;
  finalStandings = [];
});

test("league match: the winner gets the full bonus and the loser nothing", async () => {
  const payBonus = () =>
    clubPrizesService.payLeagueMatchBonuses({
      db: TRANSACTION,
      match: LEAGUE_MATCH,
      winnerClubId: "away",
    });

  assert.equal((await payBonus()).length, 1);
  assert.deepEqual(await payBonus(), []); // Already paid

  assert.deepEqual([...rewardByClubId], [["away", { coins: 1000, vipHours: 6, vipQuantity: 1 }]]);
  assert.deepEqual([...paidPeriods], ["league_match_bonus match:away"]);
});

test("league match: a draw pays half of the bonus to each club", async () => {
  await clubPrizesService.payLeagueMatchBonuses({
    db: TRANSACTION,
    match: LEAGUE_MATCH,
    winnerClubId: null,
  });

  const drawBonus = { coins: 500, vipHours: 3, vipQuantity: 1 };
  assert.deepEqual(
    [...rewardByClubId],
    [
      ["home", drawBonus],
      ["away", drawBonus],
    ]
  );
});

test("league: the first four of each division are paid once and their leaders notified", async () => {
  finalStandings = [1, 4].flatMap((divisionNumber) =>
    Array.from({ length: 6 }, (_, index) => ({
      clubId: `${divisionNumber}-${index + 1}`,
      divisionNumber,
    }))
  );

  const result = await clubPrizesService.processLeaguePrizes(SEASON_ID);
  const secondResult = await clubPrizesService.processLeaguePrizes(SEASON_ID);

  assert.deepEqual([result.paidPrizesCount, secondResult.paidPrizesCount], [8, 0]);
  assert.deepEqual(
    [...rewardByClubId].map(([clubId, reward]) => [clubId, reward.coins, reward.vipQuantity]),
    [
      ["1-1", 120000, 35],
      ["1-2", 90000, 25],
      ["1-3", 60000, 20],
      ["1-4", 40000, 15],
      ["4-1", 20000, 5],
      ["4-2", 14000, 4],
      ["4-3", 10000, 3],
      ["4-4", 7000, 2],
    ]
  );
  assert.equal(rewardByClubId.get("1-1").vipHours, 24);
  assert.equal(notify.mock.callCount(), 1);
  assert.equal(notify.mock.calls[0].arguments[0].length, 8);
});

test("league: a prize that fails does not undo the others, and the next run pays the rest", async () => {
  finalStandings = ["first", "second", "third"].map((clubId) => ({ clubId, divisionNumber: 1 }));
  failingClubId = "second";

  await assert.rejects(clubPrizesService.processLeaguePrizes(SEASON_ID), /Database is down/);
  assert.deepEqual([...rewardByClubId.keys()], ["first"]);
  assert.equal(notify.mock.calls[0].arguments[0].length, 1);

  // The transaction of the failed prize was rolled back, which this fake database does not do
  paidPeriods.delete("league_prize league:1:2");
  failingClubId = null;
  const result = await clubPrizesService.processLeaguePrizes(SEASON_ID);
  assert.equal(result.paidPrizesCount, 2);
});

test("cup: champion, finalist and third place are paid, whatever side the champion played", async () => {
  for (const [winnerClubId, finalistClubId] of [
    ["home", "away"],
    ["away", "home"],
  ]) {
    rewardByClubId.clear();
    await clubPrizesService.processCupPrizes({
      competitionId: `cup-won-by-${winnerClubId}`,
      seasonId: SEASON_ID,
      cupName: "Copa Brazuca",
      cupRules: storedCupRules,
      clubHomeId: "home",
      clubAwayId: "away",
      winnerClubId,
      thirdPlaceClubId: "third",
    });

    assert.deepEqual(
      [...rewardByClubId],
      [
        [winnerClubId, { coins: 150000, vipHours: 24, vipQuantity: 50 }],
        [finalistClubId, { coins: 90000, vipHours: 24, vipQuantity: 35 }],
        ["third", { coins: 60000, vipHours: 24, vipQuantity: 25 }],
      ]
    );
  }
});

test("cup: a deleted club is skipped and the others are paid", async () => {
  const result = await clubPrizesService.processCupPrizes({
    competitionId: "cup",
    seasonId: SEASON_ID,
    cupName: "Copa do Brasil",
    cupRules: storedCupRules,
    clubHomeId: DELETED_CLUB_ID,
    clubAwayId: "away",
    winnerClubId: DELETED_CLUB_ID,
    thirdPlaceClubId: null,
  });

  assert.equal(result.paidPrizesCount, 1);
  assert.equal(rewardByClubId.get("away").coins, 90000);
});

test("cup: the stored prizes are paid, whatever the name, and a placement without a prize is not", async () => {
  const processCup = (competitionId: string, prizes: StoredCupRules["prizes"]) => {
    storedCupRules = { prizes, usesSquads: false };
    return clubPrizesService.processCupPrizes({
      competitionId,
      seasonId: SEASON_ID,
      cupName: "Copa Brazuca",
      cupRules: storedCupRules,
      clubHomeId: "home",
      clubAwayId: "away",
      winnerClubId: "away",
      thirdPlaceClubId: "third",
    });
  };

  const result = await processCup("cup", [
    { coins: 700, vipQuantity: 0 },
    { coins: 0, vipQuantity: 2 },
  ]);
  const resultWithoutPrizes = await processCup("cup-without-prizes", []);

  assert.deepEqual(result, { paidPrizesCount: 2, isPaid: true });
  assert.deepEqual(resultWithoutPrizes, { paidPrizesCount: 0, isPaid: false });
  assert.deepEqual(
    [...rewardByClubId],
    [
      ["away", { coins: 700, vipHours: 24, vipQuantity: 0 }],
      ["home", { coins: 0, vipHours: 24, vipQuantity: 2 }],
    ]
  );
});
