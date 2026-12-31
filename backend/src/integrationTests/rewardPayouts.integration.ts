import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { competitions, leagueStandings } from "@/db/schema";
import {
  createClub,
  createCup,
  createCupMatch,
  createLeague,
  createPlayer,
  createSeason,
  getVipItemId,
  HOUR_IN_SECONDS,
  readAchievementCodes,
  readClubCoins,
  readClubItemQuantity,
  readClubLotExpiries,
  readNotifications,
  readPayouts,
  readPlayer,
  readPlayerItemQuantity,
  readPlayerLotExpiries,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { listFinishedCups } from "@/repositories/cupRepository";
import { processCupPrizes, processLeaguePrizes } from "@/services/clubPrizesService";
import { backfillCupRules } from "@/services/cup/rulesBackfill";
import { processHourLeaderboardRewards } from "@/services/hourLeaderboardRewardsService";
import { checkHourSeasonRecordForHourKey } from "@/services/leaderboardService";
import { processRoundLeaderboardRewards } from "@/services/roundLeaderboardRewardsService";
import { processSeasonLeaderboardRewards } from "@/services/seasonLeaderboardRewardsService";
import { processSeasonRecordRewards } from "@/services/seasonRecordRewardsService";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const HOUR_KEY = "2026031011";
const CONCURRENT_RUNS = 5;
const PLAYER_VIP_EXPIRES_AT = new Date("2026-04-09T15:30:00.000Z"); // 30 days after NOW

let firstPlayerId: string;
let secondPlayerId: string;
let seasonId: string;

useIntegrationServices({ now: NOW });

beforeEach(async () => {
  ({ playerId: firstPlayerId } = await createPlayer());
  ({ playerId: secondPlayerId } = await createPlayer());
  seasonId = await createSeason({
    startsAt: new Date("2026-02-01T22:00:00.000Z"),
    endsAt: new Date("2026-03-09T22:00:00.000Z"),
  });
});

async function saveLeaderboard(key: string): Promise<void> {
  await redisClient.zadd(key, 9, firstPlayerId, 4, secondPlayerId);
}

// Runs the payout many times at once and then once more. Returns how many of them paid.
async function countPaidRuns<Result>(
  processRewards: () => Promise<Result>,
  getPaidCount: (result: Result) => number
): Promise<number> {
  const results = await Promise.all(Array.from({ length: CONCURRENT_RUNS }, processRewards));
  results.push(await processRewards());
  return results.filter((result) => getPaidCount(result) > 0).length;
}

async function readRewards(playerId: string, vipHours: number) {
  assert.deepEqual(await readPlayerLotExpiries(playerId), [
    { expiresAt: PLAYER_VIP_EXPIRES_AT, expiresAfterSeasonId: null },
  ]);

  return {
    coins: (await readPlayer(playerId)).coins,
    vips: await readPlayerItemQuantity(playerId, await getVipItemId(vipHours * HOUR_IN_SECONDS)),
  };
}

test("the hour rewards are paid once under concurrent calls", async () => {
  await saveLeaderboard(`leaderboard:v1:hour:${HOUR_KEY}`);

  const paidRunsCount = await countPaidRuns(
    () => processHourLeaderboardRewards(HOUR_KEY),
    (result) => result.rewardedPlayersCount
  );

  assert.equal(paidRunsCount, 1);
  assert.deepEqual(await readRewards(firstPlayerId, 1), { coins: 150, vips: 1 });
  assert.deepEqual(await readRewards(secondPlayerId, 0.5), { coins: 90, vips: 1 });
  assert.deepEqual(await readPayouts(), [{ type: "hour", periodKey: HOUR_KEY }]);
  assert.deepEqual(await readAchievementCodes(firstPlayerId), ["hour_top_3"]);
  assert.deepEqual((await readNotifications(firstPlayerId)).map(({ type }) => type).sort(), [
    "achievement_unlocked",
    "system",
    "vip_received",
  ]);
});

test("the round rewards are paid once under concurrent calls", async () => {
  const roundId = "66666666-6666-4666-8666-666666666666:3";
  await saveLeaderboard(`leaderboard:v1:round:${roundId}`);

  const paidRunsCount = await countPaidRuns(
    () => processRoundLeaderboardRewards({ roundId }),
    (result) => result.rewardedPlayersCount
  );

  assert.equal(paidRunsCount, 1);
  assert.deepEqual(await readRewards(firstPlayerId, 24), { coins: 2500, vips: 1 });
  assert.deepEqual(await readRewards(secondPlayerId, 12), { coins: 1700, vips: 1 });
  assert.deepEqual(await readPayouts(), [{ type: "round", periodKey: roundId }]);
});

test("the season rewards are paid once under concurrent calls", async () => {
  await saveLeaderboard(`leaderboard:v1:season:${seasonId}`);

  const paidRunsCount = await countPaidRuns(
    () => processSeasonLeaderboardRewards(seasonId),
    (result) => result.rewardedPlayersCount
  );

  assert.equal(paidRunsCount, 1);
  assert.deepEqual(await readRewards(firstPlayerId, 24), { coins: 40000, vips: 3 });
  assert.deepEqual(await readRewards(secondPlayerId, 24), { coins: 30000, vips: 2 });
});

test("the season record rewards are paid once under concurrent calls, to every tied holder", async () => {
  await redisClient.zadd(`leaderboard:v1:hour:${HOUR_KEY}`, 9, firstPlayerId, 9, secondPlayerId);
  await db.transaction((transaction) =>
    checkHourSeasonRecordForHourKey({ db: transaction, seasonId, hourKey: HOUR_KEY })
  );

  const paidRunsCount = await countPaidRuns(
    () => processSeasonRecordRewards({ seasonId, type: "hour_goals" }),
    (result) => result.rewardedPlayersCount
  );

  assert.equal(paidRunsCount, 1);
  assert.deepEqual(await readRewards(firstPlayerId, 24), { coins: 10000, vips: 1 });
  assert.deepEqual(await readRewards(secondPlayerId, 24), { coins: 10000, vips: 1 });
  assert.deepEqual(await readPayouts(), [
    { type: "season_record", periodKey: `${seasonId}:hour_goals` },
  ]);
});

test("a lower value never replaces a season record, and a higher one replaces its holders", async () => {
  const checkHour = async (hourKey: string, playerId: string, goals: number) => {
    await redisClient.zadd(`leaderboard:v1:hour:${hourKey}`, goals, playerId);
    await db.transaction((transaction) =>
      checkHourSeasonRecordForHourKey({ db: transaction, seasonId, hourKey })
    );
  };

  await checkHour("2026030110", firstPlayerId, 5);
  await checkHour("2026030111", secondPlayerId, 8);
  await checkHour("2026030112", firstPlayerId, 7);

  await processSeasonRecordRewards({ seasonId, type: "hour_goals" });
  assert.equal((await readPlayer(firstPlayerId)).coins, 0);
  assert.equal((await readPlayer(secondPlayerId)).coins, 10000);
});

test("the league and cup prizes are paid once per club under concurrent calls", async () => {
  const championClubId = await createClub("Champion");
  const runnerUpClubId = await createClub("Runner-up");
  await createLeague({ seasonId, clubIds: [championClubId, runnerUpClubId] });
  await db
    .update(leagueStandings)
    .set({ points: 3 })
    .where(eq(leagueStandings.clubId, championClubId));
  const cupId = await createCup({ seasonId, name: "Copa do Brasil" });
  await createCupMatch({
    roundSlug: "final",
    competitionId: cupId,
    clubHomeId: championClubId,
    clubAwayId: runnerUpClubId,
    winnerClubId: runnerUpClubId,
    status: "finished",
    date: new Date("2026-03-08T22:00:00.000Z"),
  });
  const vipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);

  await Promise.all(
    Array.from({ length: CONCURRENT_RUNS }, async () => {
      await processLeaguePrizes(seasonId);
      const [finishedCup] = await listFinishedCups({ db });
      await processCupPrizes(finishedCup);
    })
  );

  // Champion: first in the league and finalist of the cup. Runner-up: the other way around
  assert.equal(await readClubCoins(championClubId), 120000 + 90000);
  assert.equal(await readClubCoins(runnerUpClubId), 90000 + 120000);
  assert.equal(await readClubItemQuantity(championClubId, vipItemId), 35 + 25);
  assert.equal(await readClubItemQuantity(runnerUpClubId, vipItemId), 25 + 35);
  assert.deepEqual(await readClubLotExpiries(championClubId), [
    { expiresAt: null, expiresAfterSeasonId: seasonId },
  ]);
  assert.equal((await readPayouts()).length, 4);
});

test("the known cups pay the same with stored rules as they did by their names", async () => {
  const vipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  // The amounts paid before the rules were stored. A cup with another name had no prize.
  const prizesByCupName: Record<string, number[][]> = {
    "Copa do Brasil": [
      [120000, 35],
      [90000, 25],
      [60000, 20],
    ],
    "Copa Brazuca": [
      [150000, 50],
      [90000, 35],
      [60000, 25],
    ],
    "Other cup": [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
  };
  const payFinishedCup = async (name: string, isBackfilled: boolean) => {
    const podiumClubIds: string[] = [];
    for (const placement of [1, 2, 3, 4]) {
      podiumClubIds.push(await createClub(`${name} ${placement} ${isBackfilled}`));
    }
    const [champion, finalist, third, fourth] = podiumClubIds;
    const competitionId = await createCup({ seasonId, name });
    const finishedMatch = {
      roundSlug: "final" as const,
      competitionId,
      status: "finished" as const,
      date: new Date("2026-03-08T22:00:00.000Z"),
    };
    await createCupMatch({
      ...finishedMatch,
      clubHomeId: finalist,
      clubAwayId: champion,
      winnerClubId: champion,
    });
    await createCupMatch({
      ...finishedMatch,
      clubHomeId: third,
      clubAwayId: fourth,
      winnerClubId: third,
      isThirdPlace: true,
    });
    if (isBackfilled) {
      assert.equal(await backfillCupRules(), 1);
      assert.equal(await backfillCupRules(), 0);
    }
    const [{ cupRules }] = await db
      .select({ cupRules: competitions.cupRules })
      .from(competitions)
      .where(eq(competitions.id, competitionId));
    assert.equal(cupRules !== null, isBackfilled);

    const finishedCups = await listFinishedCups({ db });
    await processCupPrizes(finishedCups.find((cup) => cup.competitionId === competitionId));
    await db.delete(competitions).where(eq(competitions.id, competitionId));

    return Promise.all(
      [champion, finalist, third].map(async (clubId) => [
        await readClubCoins(clubId),
        await readClubItemQuantity(clubId, vipItemId),
      ])
    );
  };

  for (const [name, prizes] of Object.entries(prizesByCupName)) {
    assert.deepEqual(await payFinishedCup(name, false), prizes, `${name} before the backfill`);
    assert.deepEqual(await payFinishedCup(name, true), prizes, `${name} after the backfill`);
  }
});

test("the backfill does not change a cup that has rules, whatever its name", async () => {
  const cupRules = { prizes: [{ coins: 10, vipQuantity: 1 }], usesSquads: false };
  await createCup({ seasonId, name: "Copa Brazuca", cupRules });

  assert.equal(await backfillCupRules(), 0);

  const [cup] = await db.select({ cupRules: competitions.cupRules }).from(competitions);
  assert.deepEqual(cup.cupRules, cupRules);
});

test("a payout that fails is rolled back and can be paid later", async () => {
  const { playerId: deletedPlayerId } = await createPlayer({ deletedAt: NOW });
  const leaderboardKey = `leaderboard:v1:hour:${HOUR_KEY}`;
  await redisClient.zadd(leaderboardKey, 9, firstPlayerId, 5, "not-a-player-id");

  await assert.rejects(processHourLeaderboardRewards(HOUR_KEY));
  assert.equal((await readPlayer(firstPlayerId)).coins, 0);
  assert.deepEqual(await readPayouts(), []);

  // A deleted player is skipped, and the others keep their placement
  await redisClient.zrem(leaderboardKey, "not-a-player-id");
  await redisClient.zadd(leaderboardKey, 12, deletedPlayerId);
  await processHourLeaderboardRewards(HOUR_KEY);
  assert.equal((await readPlayer(firstPlayerId)).coins, 90);
  assert.equal((await readPlayer(deletedPlayerId)).coins, 0);
});
