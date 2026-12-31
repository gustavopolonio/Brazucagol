import { importWithoutStartingWorker, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import {
  createClub,
  createCup,
  createCupMatch,
  createLeague,
  createLeagueMatch,
  createPlayer,
  createSeason,
  getVipItemId,
  HOUR_IN_SECONDS,
  readClubCoins,
  readClubItemQuantity,
  readClubLotExpiries,
  readMatch,
  readNotifications,
  readPayouts,
  readPlayer,
  readPlayerItemQuantity,
  readPlayerTotalStats,
  readStandings,
  type TestLeague,
} from "@/integrationTests/fixtures";
import { redisClient } from "@/lib/redis";
import { attemptGoalAction } from "@/services/goalScoringService";
import { startGameplayPresence } from "@/services/gameplayPresenceStore";

const ROUND_STARTS_AT = new Date("2026-03-09T22:00:00.000Z");
const ROUND_ENDS_AT = new Date("2026-03-10T22:00:00.000Z");
const DURING_ROUND = new Date("2026-03-10T15:30:00.000Z");
const WIN_BONUS_VIP_SECONDS = 6 * HOUR_IN_SECONDS;
const DRAW_BONUS_VIP_SECONDS = 3 * HOUR_IN_SECONDS;

let worker: typeof import("@/workers/matchLifecycleWorker");
let seasonRewardsWorker: typeof import("@/workers/seasonLeaderboardRewardsWorker");
let homeClubId: string;
let awayClubId: string;
let seasonId: string;
let league: TestLeague;

useIntegrationServices({ now: DURING_ROUND });

before(async () => {
  worker = await importWithoutStartingWorker(() => import("@/workers/matchLifecycleWorker"));
  seasonRewardsWorker = await importWithoutStartingWorker(
    () => import("@/workers/seasonLeaderboardRewardsWorker")
  );
});

beforeEach(async () => {
  mock.method(Math, "random", () => 0); // Every kick scores
  homeClubId = await createClub("Home");
  awayClubId = await createClub("Away");
  seasonId = await createSeason({
    startsAt: new Date("2026-03-01T22:00:00.000Z"),
    endsAt: ROUND_ENDS_AT,
  });
  league = await createLeague({ seasonId, clubIds: [homeClubId, awayClubId] });
});

function createRoundMatch(
  match: Partial<Parameters<typeof createLeagueMatch>[0]> = {}
): Promise<string> {
  return createLeagueMatch({
    ...league,
    clubHomeId: homeClubId,
    clubAwayId: awayClubId,
    date: ROUND_STARTS_AT,
    ...match,
  });
}

test("a round starts at its date and finishes 24 hours later", async () => {
  const matchId = await createRoundMatch({ status: "pending" });
  const oneMillisecondBefore = (date: Date) => new Date(date.getTime() - 1);

  await worker.startDueRound({ currentTime: oneMillisecondBefore(ROUND_STARTS_AT) });
  assert.equal((await readMatch(matchId)).status, "pending");

  await worker.startDueRound({ currentTime: ROUND_STARTS_AT });
  assert.equal((await readMatch(matchId)).status, "in_progress");

  await worker.finishDueRound({ currentTime: oneMillisecondBefore(ROUND_ENDS_AT) });
  assert.equal((await readMatch(matchId)).status, "in_progress");

  await worker.finishDueRound({ currentTime: ROUND_ENDS_AT });
  assert.equal((await readMatch(matchId)).status, "finished");
});

test("a finished round pays the players and the winner club and starts the next round", async () => {
  const matchId = await createRoundMatch();
  const nextMatchId = await createRoundMatch({
    status: "pending",
    date: ROUND_ENDS_AT,
    leagueRound: 2,
  });
  const { playerId } = await createPlayer({
    clubId: homeClubId,
    role: "president",
    totalStats: { penaltyGoal: 5, penaltyAttempts: 6 },
  });
  await startGameplayPresence(playerId);
  await redisClient.del(`cooldown:v1:penalty:${playerId}`, `cooldown:v1:trail:${playerId}`);
  await attemptGoalAction({ playerId, matchId, actionType: "penalty" });
  await attemptGoalAction({ playerId, matchId, actionType: "trail" });
  const coinsFromGoals = 10 + 25;

  mock.timers.setTime(ROUND_ENDS_AT.getTime());
  await worker.runMatchLifecycleWorkerOnce();
  await worker.runMatchLifecycleWorkerOnce(); // Nothing is finished or paid again

  const match = await readMatch(matchId);
  assert.equal(match.status, "finished");
  assert.equal(match.winnerClubId, homeClubId);
  assert.equal((await readMatch(nextMatchId)).status, "in_progress");

  const homeStandings = await readStandings(homeClubId);
  const awayStandings = await readStandings(awayClubId);
  assert.deepEqual(
    [homeStandings.points, homeStandings.wins, homeStandings.goalsFor, homeStandings.matchesPlayed],
    [3, 1, 2, 1]
  );
  assert.deepEqual(
    [awayStandings.points, awayStandings.defeats, awayStandings.goalsAgainst],
    [0, 1, 2]
  );

  const totalStats = await readPlayerTotalStats(playerId);
  assert.deepEqual(
    [totalStats.penaltyGoal, totalStats.penaltyAttempts, totalStats.trailGoal],
    [6, 7, 1]
  );

  // First place of the round
  const dayVipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  assert.equal((await readPlayer(playerId)).coins, coinsFromGoals + 2500);
  assert.equal(await readPlayerItemQuantity(playerId, dayVipItemId), 1);

  // League win bonus
  assert.equal(await readClubCoins(homeClubId), 1000);
  assert.equal(await readClubCoins(awayClubId), 0);
  assert.equal(
    await readClubItemQuantity(homeClubId, await getVipItemId(WIN_BONUS_VIP_SECONDS)),
    1
  );
  assert.deepEqual(await readClubLotExpiries(homeClubId), [
    { expiresAt: null, expiresAfterSeasonId: seasonId },
  ]);
  assert.deepEqual(
    (await readPayouts()).sort((payout, otherPayout) =>
      payout.type.localeCompare(otherPayout.type)
    ),
    [
      { type: "league_match_bonus", periodKey: `${matchId}:${homeClubId}` },
      { type: "round", periodKey: `${league.competitionId}:1` },
    ]
  );

  const notificationReasons = (await readNotifications(playerId)).map(
    ({ payload }) => payload.reason
  );
  assert.equal(notificationReasons.filter((reason) => reason === "league_match_bonus").length, 1);
});

test("workers finishing the same round at the same time finish it once", async () => {
  await createRoundMatch({ homeGoals: 1 });

  const results = await Promise.all(
    Array.from({ length: 4 }, () => worker.finishDueRound({ currentTime: ROUND_ENDS_AT }))
  );

  assert.equal(results.filter((result) => result.matchesCount > 0).length, 1);
  assert.equal(await readClubCoins(homeClubId), 1000);
  assert.equal((await readStandings(homeClubId)).matchesPlayed, 1);
});

test("a draw gives one point and half of the bonus to each club", async () => {
  const matchId = await createRoundMatch({ homeGoals: 2, awayGoals: 2 });

  await worker.finishDueRound({ currentTime: ROUND_ENDS_AT });

  assert.equal((await readMatch(matchId)).winnerClubId, null);
  const drawVipItemId = await getVipItemId(DRAW_BONUS_VIP_SECONDS);

  for (const clubId of [homeClubId, awayClubId]) {
    const standings = await readStandings(clubId);
    assert.deepEqual([standings.points, standings.draws], [1, 1]);
    assert.equal(await readClubCoins(clubId), 500);
    assert.equal(await readClubItemQuantity(clubId, drawVipItemId), 1);
  }
});

test("a cup draw has a winner, who goes to the next match, and pays no match bonus", async () => {
  const cupId = await createCup({ seasonId, name: "Copa do Brasil" });
  const semifinalId = await createCupMatch({
    roundSlug: "semifinal",
    competitionId: cupId,
    clubHomeId: homeClubId,
    clubAwayId: awayClubId,
    date: ROUND_STARTS_AT,
    status: "in_progress",
  });
  const finalId = await createCupMatch({
    roundSlug: "final",
    competitionId: cupId,
    homeFromMatchId: semifinalId,
    date: ROUND_ENDS_AT,
  });

  await worker.finishDueRound({ currentTime: ROUND_ENDS_AT });

  const { winnerClubId } = await readMatch(semifinalId);
  assert.ok(winnerClubId === homeClubId || winnerClubId === awayClubId);
  assert.equal((await readMatch(finalId)).clubHomeId, winnerClubId);
  assert.deepEqual(await readPayouts(), []);
});

test("the last round makes the season payable: ranking, records and league prizes, once", async () => {
  await createRoundMatch();
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await redisClient.zadd(`leaderboard:v1:round:${league.competitionId}:1`, 6, playerId);
  await redisClient.zadd("leaderboard:v1:hour:2026031018", 4, playerId);
  await redisClient.zadd(`leaderboard:v1:season:${seasonId}`, 20, playerId);

  // The season date is over, but its last match is not finished yet
  await seasonRewardsWorker.runSeasonLeaderboardRewardsWorkerOnce(ROUND_ENDS_AT);
  await seasonRewardsWorker.runClubPrizesOnce(ROUND_ENDS_AT);
  assert.equal((await readPlayer(playerId)).coins, 0);

  await worker.finishDueRound({ currentTime: ROUND_ENDS_AT });

  for (let tick = 0; tick < 2; tick += 1) {
    await seasonRewardsWorker.runSeasonLeaderboardRewardsWorkerOnce(ROUND_ENDS_AT);
    await seasonRewardsWorker.runClubPrizesOnce(ROUND_ENDS_AT);
  }

  const seasonRanking = 40000;
  const hourRecord = 10000;
  const roundRecord = 20000;
  assert.equal((await readPlayer(playerId)).coins, seasonRanking + hourRecord + roundRecord);
  const payoutTypes = (await readPayouts()).map((payout) => payout.type).sort();
  assert.deepEqual(payoutTypes, [
    "league_match_bonus",
    "league_match_bonus",
    "league_prize",
    "league_prize",
    "season_leaderboard",
    "season_record",
    "season_record",
  ]);
});
