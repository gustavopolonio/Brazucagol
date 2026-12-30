import { useIntegrationServices, watchVipCap } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import {
  createClub,
  createCup,
  createCupMatch,
  createLeague,
  createLeagueMatch,
  createPlayer,
  createSeason,
  LEVEL_2_REQUIRED_GOALS,
  readAchievementCodes,
  readMatch,
  readPlayer,
  readPlayerRoundStats,
  readPlayerTotalStats,
} from "@/integrationTests/fixtures";
import { redisClient } from "@/lib/redis";
import { attemptGoalAction } from "@/services/goalScoringService";
import { startGameplayPresence } from "@/services/gameplayPresenceStore";
import type { GoalActionType } from "@/types/goal.types";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const ROUND_STARTS_AT = new Date("2026-03-09T22:00:00.000Z");
const HOUR_LEADERBOARD_KEY = "leaderboard:v1:hour:2026031012"; // 12:30 in São Paulo
const STANDARD_COOLDOWN_SECONDS = 600;
const VIP_COOLDOWN_SECONDS = 300;
const MANUAL_ACTIONS: GoalActionType[] = ["penalty", "free_kick", "trail"];
const ALWAYS_SCORES = 0;
const ALWAYS_MISSES = 0.999;

let homeClubId: string;
let awayClubId: string;
let seasonId: string;
let competitionId: string;
let matchId: string;

useIntegrationServices({ now: NOW });

beforeEach(async () => {
  mock.method(Math, "random", () => ALWAYS_SCORES);
  homeClubId = await createClub("Home");
  awayClubId = await createClub("Away");
  seasonId = await createSeason({
    startsAt: new Date("2026-03-01T22:00:00.000Z"),
    endsAt: new Date("2026-04-01T22:00:00.000Z"),
  });
  const league = await createLeague({ seasonId, clubIds: [homeClubId, awayClubId] });
  competitionId = league.competitionId;
  matchId = await createLeagueMatch({
    ...league,
    clubHomeId: homeClubId,
    clubAwayId: awayClubId,
    date: ROUND_STARTS_AT,
    leagueRound: 7,
  });
});

// Connects the player and removes the cooldowns created by it, as if they had expired
async function connectReadyPlayer(playerId: string): Promise<void> {
  await startGameplayPresence(playerId);
  await redisClient.del(
    MANUAL_ACTIONS.map((actionType) => `cooldown:v1:${actionType}:${playerId}`)
  );
}

// The TTL follows the clock of the Redis server, so only the range is checked
async function assertCooldownSeconds(
  key: string,
  { above, upTo }: { above: number; upTo: number }
): Promise<void> {
  const remainingSeconds = await redisClient.ttl(key);
  assert.ok(remainingSeconds > above && remainingSeconds <= upTo, `${key}: ${remainingSeconds}`);
}

async function readLeaderboardGoals(playerId: string) {
  return {
    hour: await redisClient.zscore(HOUR_LEADERBOARD_KEY, playerId),
    round: await redisClient.zscore(`leaderboard:v1:round:${competitionId}:7`, playerId),
    season: await redisClient.zscore(`leaderboard:v1:season:${seasonId}`, playerId),
  };
}

test("login creates the presence, the auto goal schedule and the three manual cooldowns", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });

  await startGameplayPresence(playerId);

  assert.equal(
    await redisClient.zscore("gameplay:v1:online_players", playerId),
    String(NOW.getTime())
  );
  assert.equal(
    await redisClient.zscore("auto_goal:v1:schedule", playerId),
    String(NOW.getTime() + STANDARD_COOLDOWN_SECONDS * 1000)
  );

  for (const actionType of MANUAL_ACTIONS) {
    await assertCooldownSeconds(`cooldown:v1:${actionType}:${playerId}`, {
      above: VIP_COOLDOWN_SECONDS,
      upTo: STANDARD_COOLDOWN_SECONDS,
    });
    const result = await attemptGoalAction({ playerId, matchId, actionType });
    assert.equal(result.status, "cooldown");
  }

  assert.deepEqual(await readPlayerRoundStats(playerId), []);
});

test("a goal is counted once in the match, the player stats, the coins and the leaderboards", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await connectReadyPlayer(playerId);

  const result = await attemptGoalAction({ playerId, matchId, actionType: "penalty" });

  assert.deepEqual(result, {
    status: "scored",
    matchId,
    playerId,
    actionType: "penalty",
    homeGoals: 1,
    awayGoals: 0,
    playerLevel: 1,
    effectiveTotalGoals: 1,
  });
  await assertCooldownSeconds(`cooldown:v1:penalty:${playerId}`, {
    above: VIP_COOLDOWN_SECONDS,
    upTo: STANDARD_COOLDOWN_SECONDS,
  });

  // Blocked by the cooldown: nothing below may change
  const blockedResult = await attemptGoalAction({ playerId, matchId, actionType: "penalty" });
  assert.equal(blockedResult.status, "cooldown");

  const match = await readMatch(matchId);
  assert.deepEqual([match.homeGoals, match.awayGoals], [1, 0]);
  const roundStats = await readPlayerRoundStats(playerId);
  assert.equal(roundStats.length, 1);
  assert.equal(roundStats[0].matchId, matchId);
  assert.equal(roundStats[0].penaltyGoal, 1);
  assert.equal(roundStats[0].penaltyAttempts, 1);
  assert.equal((await readPlayer(playerId)).coins, 10);
  assert.deepEqual(await readLeaderboardGoals(playerId), { hour: "1", round: "1", season: "1" });
  assert.deepEqual(await readAchievementCodes(playerId), ["first_goal"]);
  // The total stats are only updated when the match finishes
  assert.equal((await readPlayerTotalStats(playerId)).penaltyGoal, 0);
});

test("each action has its own cooldown and stats, and the away goals go to the away club", async () => {
  const { playerId } = await createPlayer({ clubId: awayClubId });
  await connectReadyPlayer(playerId);

  for (const actionType of MANUAL_ACTIONS) {
    const result = await attemptGoalAction({ playerId, matchId, actionType });
    assert.equal(result.status, "scored");
  }

  const match = await readMatch(matchId);
  assert.deepEqual([match.homeGoals, match.awayGoals], [0, 3]);
  const [roundStats] = await readPlayerRoundStats(playerId);
  assert.deepEqual(
    [roundStats.penaltyGoal, roundStats.freeKickGoal, roundStats.trailGoal],
    [1, 1, 1]
  );
  assert.equal((await readPlayer(playerId)).coins, 10 + 15 + 25);
  assert.deepEqual(await readLeaderboardGoals(playerId), { hour: "3", round: "3", season: "3" });
});

test("a missed kick starts the cooldown and counts only as an attempt", async () => {
  mock.method(Math, "random", () => ALWAYS_MISSES);
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await connectReadyPlayer(playerId);

  const result = await attemptGoalAction({ playerId, matchId, actionType: "trail" });

  assert.equal(result.status, "missed");
  assert.equal((await readMatch(matchId)).homeGoals, 0);
  const [roundStats] = await readPlayerRoundStats(playerId);
  assert.deepEqual([roundStats.trailGoal, roundStats.trailAttempts], [0, 1]);
  assert.equal((await readPlayer(playerId)).coins, 0);
  assert.deepEqual(await readLeaderboardGoals(playerId), { hour: null, round: null, season: null });
  assert.equal(await redisClient.exists(`cooldown:v1:trail:${playerId}`), 1);
});

test("concurrent attempts of the same action count only one goal", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await connectReadyPlayer(playerId);

  const results = await Promise.all(
    Array.from({ length: 8 }, () => attemptGoalAction({ playerId, matchId, actionType: "penalty" }))
  );

  assert.deepEqual(results.map((result) => result.status).sort(), [
    ...Array(7).fill("cooldown"),
    "scored",
  ]);
  assert.equal((await readMatch(matchId)).homeGoals, 1);
  assert.equal((await readPlayerRoundStats(playerId))[0].penaltyAttempts, 1);
  assert.deepEqual(await readLeaderboardGoals(playerId), { hour: "1", round: "1", season: "1" });
});

test("concurrent goals of many players are all counted", async () => {
  const players = await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      createPlayer({ clubId: index % 3 === 0 ? awayClubId : homeClubId })
    )
  );
  await Promise.all(players.map(({ playerId }) => connectReadyPlayer(playerId)));

  await Promise.all(
    players.map(({ playerId }) => attemptGoalAction({ playerId, matchId, actionType: "free_kick" }))
  );

  const match = await readMatch(matchId);
  assert.deepEqual([match.homeGoals, match.awayGoals], [8, 4]);
});

test("a VIP player gets the short cooldown on login and after a kick", async () => {
  const { playerId } = await createPlayer({
    clubId: homeClubId,
    vipExpiresAt: new Date(NOW.getTime() + 60_000),
  });
  const penaltyKey = `cooldown:v1:penalty:${playerId}`;
  const vipCap = watchVipCap();

  await startGameplayPresence(playerId);
  await assertCooldownSeconds(penaltyKey, { above: 0, upTo: VIP_COOLDOWN_SECONDS });

  await redisClient.del(penaltyKey);
  await attemptGoalAction({ playerId, matchId, actionType: "penalty" });
  await assertCooldownSeconds(penaltyKey, { above: 0, upTo: VIP_COOLDOWN_SECONDS });

  vipCap.assertNotUsed();
});

test("the player levels up when the finished and current matches reach the required goals", async () => {
  const { playerId } = await createPlayer({
    clubId: homeClubId,
    totalStats: { autoGoal: LEVEL_2_REQUIRED_GOALS - 10, trailGoal: 8 },
  });
  await connectReadyPlayer(playerId);

  const firstResult = await attemptGoalAction({ playerId, matchId, actionType: "penalty" });
  assert.ok(firstResult.status === "scored");
  assert.equal(firstResult.effectiveTotalGoals, LEVEL_2_REQUIRED_GOALS - 1);
  assert.equal((await readPlayer(playerId)).level, 1);

  const secondResult = await attemptGoalAction({ playerId, matchId, actionType: "trail" });
  assert.ok(secondResult.status === "scored");
  assert.equal(secondResult.playerLevel, 2);
  assert.equal((await readPlayer(playerId)).level, 2);
});

test("a kick outside a match in progress changes nothing and keeps the action ready", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await connectReadyPlayer(playerId);
  const pendingMatchId = await createLeagueMatch({
    competitionId,
    divisionId: null,
    clubHomeId: homeClubId,
    clubAwayId: awayClubId,
    date: new Date("2026-03-10T22:00:00.000Z"),
    status: "pending",
  });

  const result = await attemptGoalAction({
    playerId,
    matchId: pendingMatchId,
    actionType: "penalty",
  });

  assert.deepEqual(result, { status: "match_not_in_progress" });
  assert.equal(await redisClient.exists(`cooldown:v1:penalty:${playerId}`), 0);
  assert.deepEqual(await readPlayerRoundStats(playerId), []);
});

test("a goal that fails to be saved gives the action back", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await connectReadyPlayer(playerId);
  mock.method(Math, "random", () => {
    throw new Error("Failure in the middle of the transaction.");
  });

  await assert.rejects(attemptGoalAction({ playerId, matchId, actionType: "penalty" }));

  assert.equal(await redisClient.exists(`cooldown:v1:penalty:${playerId}`), 0);
  assert.deepEqual(await readPlayerRoundStats(playerId), []);
});

for (const { name, cupRules, expectedHomeGoals } of [
  { name: "Copa Brazuca", cupRules: undefined, expectedHomeGoals: 0 }, // From before the rules were stored
  { name: "Copa Brazuca", cupRules: { prizes: [], usesSquads: true }, expectedHomeGoals: 0 },
  { name: "Copa de Verão", cupRules: { prizes: [], usesSquads: true }, expectedHomeGoals: 0 },
  { name: "Copa de Verão", cupRules: { prizes: [], usesSquads: false }, expectedHomeGoals: 1 },
  { name: "Copa do Brasil", cupRules: undefined, expectedHomeGoals: 1 },
]) {
  test(`a goal outside the squad counts for the player and ${expectedHomeGoals} for the club: ${name}, usesSquads ${cupRules?.usesSquads}`, async () => {
    const cupId = await createCup({ seasonId, name, cupRules });
    const cupMatchId = await createCupMatch({
      roundSlug: "final",
      competitionId: cupId,
      clubHomeId: homeClubId,
      clubAwayId: awayClubId,
      date: ROUND_STARTS_AT,
      status: "in_progress",
    });
    const { playerId } = await createPlayer({ clubId: homeClubId });
    await connectReadyPlayer(playerId);

    const result = await attemptGoalAction({
      playerId,
      matchId: cupMatchId,
      actionType: "penalty",
    });

    assert.equal(result.status, "scored");
    assert.equal((await readMatch(cupMatchId)).homeGoals, expectedHomeGoals);
    assert.equal((await readPlayerRoundStats(playerId))[0].penaltyGoal, 1);
    assert.equal(await redisClient.zscore(`leaderboard:v1:season:${seasonId}`, playerId), "1");
  });
}
