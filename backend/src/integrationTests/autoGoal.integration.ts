import { importWithoutStartingWorker, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { once } from "node:events";
import { before, beforeEach, mock, test } from "node:test";
import {
  createClub,
  createLeague,
  createLeagueMatch,
  createPlayer,
  createSeason,
  readMatch,
  readPlayerRoundStats,
} from "@/integrationTests/fixtures";
import { redisClient } from "@/lib/redis";
import { cleanupOfflinePresenceAtomically } from "@/services/gameplayPresenceStore";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const NOW_MILLISECONDS = NOW.getTime();
const ONLINE_WINDOW_MILLISECONDS = 60_000;
const ONLINE_PLAYERS_KEY = "gameplay:v1:online_players";
const SCHEDULE_KEY = "auto_goal:v1:schedule";
const SCORED_CHANNEL = "auto_goal:v1:scored_channel";

let runAutoGoalWorkerOnce: () => Promise<void>;
let homeClubId: string;
let seasonId: string;
let matchId: string;

useIntegrationServices({ now: NOW });

before(async () => {
  ({ runAutoGoalWorkerOnce } = await importWithoutStartingWorker(
    () => import("@/workers/autoGoalWorker")
  ));
});

beforeEach(async () => {
  homeClubId = await createClub("Home");
  const awayClubId = await createClub("Away");
  seasonId = await createSeason({
    startsAt: new Date("2026-03-01T22:00:00.000Z"),
    endsAt: new Date("2026-04-01T22:00:00.000Z"),
  });
  const league = await createLeague({ seasonId, clubIds: [homeClubId, awayClubId] });
  matchId = await createLeagueMatch({
    ...league,
    clubHomeId: homeClubId,
    clubAwayId: awayClubId,
    date: new Date("2026-03-09T22:00:00.000Z"),
  });
});

interface SchedulePlayerProps {
  playerId: string;
  lastSeen?: number;
  nextAutoGoal?: number;
}

async function schedulePlayer({
  playerId,
  lastSeen = NOW_MILLISECONDS,
  nextAutoGoal = NOW_MILLISECONDS,
}: SchedulePlayerProps): Promise<void> {
  await redisClient.zadd(ONLINE_PLAYERS_KEY, lastSeen, playerId);
  await redisClient.zadd(SCHEDULE_KEY, nextAutoGoal, playerId);
}

test("a due player scores once, is scheduled again and the goal is published", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await schedulePlayer({ playerId });
  const subscriber = redisClient.duplicate();
  await subscriber.subscribe(SCORED_CHANNEL);
  const publishedMessage = once(subscriber, "message");

  await runAutoGoalWorkerOnce();
  await runAutoGoalWorkerOnce(); // Not due anymore

  const [channel, message] = await publishedMessage;
  await subscriber.quit();
  assert.equal(channel, SCORED_CHANNEL);
  assert.deepEqual(JSON.parse(message), {
    status: "scored",
    matchId,
    playerId,
    actionType: "auto",
    homeGoals: 1,
    awayGoals: 0,
    playerLevel: 1,
    effectiveTotalGoals: 1,
  });
  assert.equal((await readMatch(matchId)).homeGoals, 1);
  const [roundStats] = await readPlayerRoundStats(playerId);
  assert.deepEqual([roundStats.autoGoal, roundStats.autoGoalAttempts], [1, 1]);
  assert.equal(await redisClient.zscore(`leaderboard:v1:season:${seasonId}`, playerId), "1");
  assert.equal(
    await redisClient.zscore(SCHEDULE_KEY, playerId),
    String(NOW_MILLISECONDS + 600_000)
  );
});

test("two workers running at the same time count one goal", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await schedulePlayer({ playerId });

  await Promise.all([runAutoGoalWorkerOnce(), runAutoGoalWorkerOnce(), runAutoGoalWorkerOnce()]);

  assert.equal((await readMatch(matchId)).homeGoals, 1);
});

test("a VIP player is scheduled again after 5 minutes", async () => {
  const { playerId } = await createPlayer({
    clubId: homeClubId,
    vipExpiresAt: new Date(NOW_MILLISECONDS + 1),
  });
  await schedulePlayer({ playerId });

  await runAutoGoalWorkerOnce();

  assert.equal(
    await redisClient.zscore(SCHEDULE_KEY, playerId),
    String(NOW_MILLISECONDS + 300_000)
  );
});

test("a player who is not due does not score", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await schedulePlayer({ playerId, nextAutoGoal: NOW_MILLISECONDS + 1 });

  await runAutoGoalWorkerOnce();
  assert.equal((await readMatch(matchId)).homeGoals, 0);

  mock.timers.setTime(NOW_MILLISECONDS + 1);
  await runAutoGoalWorkerOnce();
  assert.equal((await readMatch(matchId)).homeGoals, 1);
});

test("an offline player does not score and loses the schedule and the cooldowns", async () => {
  const { playerId } = await createPlayer({ clubId: homeClubId });
  await schedulePlayer({ playerId, lastSeen: NOW_MILLISECONDS - ONLINE_WINDOW_MILLISECONDS - 1 });
  await redisClient.set(`cooldown:v1:penalty:${playerId}`, "init", "EX", 600);

  await runAutoGoalWorkerOnce();

  assert.equal((await readMatch(matchId)).homeGoals, 0);
  assert.equal(await redisClient.zscore(SCHEDULE_KEY, playerId), null);
  assert.equal(await redisClient.zscore(ONLINE_PLAYERS_KEY, playerId), null);
  assert.equal(await redisClient.exists(`cooldown:v1:penalty:${playerId}`), 0);
});

test("the offline cleanup removes only the players outside the online window", async () => {
  const lastSeenByPlayerId = {
    offline: NOW_MILLISECONDS - ONLINE_WINDOW_MILLISECONDS - 1,
    lastOnlineMillisecond: NOW_MILLISECONDS - ONLINE_WINDOW_MILLISECONDS,
    online: NOW_MILLISECONDS,
  };

  for (const [playerId, lastSeen] of Object.entries(lastSeenByPlayerId)) {
    await schedulePlayer({ playerId, lastSeen });

    for (const actionType of ["penalty", "free_kick", "trail"]) {
      await redisClient.set(`cooldown:v1:${actionType}:${playerId}`, "init", "EX", 600);
    }
  }

  assert.deepEqual(await cleanupOfflinePresenceAtomically(NOW_MILLISECONDS), ["offline"]);

  const remainingPlayerIds = ["lastOnlineMillisecond", "online"];
  assert.deepEqual(await redisClient.zrange(ONLINE_PLAYERS_KEY, 0, -1), remainingPlayerIds);
  assert.deepEqual(await redisClient.zrange(SCHEDULE_KEY, 0, -1), remainingPlayerIds);
  assert.deepEqual(await redisClient.keys("cooldown:v1:*:offline"), []);
  assert.equal((await redisClient.keys("cooldown:v1:*")).length, 6);
});
