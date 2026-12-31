import { importWithoutStartingWorker, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import {
  createClub,
  createLeague,
  createLeagueMatch,
  createPlayer,
  createSeason,
  createSessionCookie,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { gameStatusRoutes } from "@/routes/gameStatus";
import { publicSeasonsRoutes } from "@/routes/seasons";
import { checkHourSeasonRecordForHourKey } from "@/services/leaderboardService";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const FIRST_ROUND_STARTS_AT = new Date("2026-03-09T22:00:00.000Z");
const SECOND_ROUND_STARTS_AT = new Date("2026-03-10T22:00:00.000Z");
const SEASON_ENDS_AT = new Date("2026-03-11T22:00:00.000Z");

const { finishDueRound, startDueRound } = await importWithoutStartingWorker(
  () => import("@/workers/matchLifecycleWorker")
);

let fastify: FastifyInstance;

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(gameStatusRoutes);
  fastify.register(publicSeasonsRoutes);
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(() => fastify.close());

async function get(url: string, cookie?: string) {
  const response = await fastify.inject({ method: "GET", url, headers: cookie ? { cookie } : {} });
  assert.equal(response.statusCode, 200, response.body);
  return response.json();
}

async function createTwoRoundSeason(): Promise<string> {
  const clubHomeId = await createClub("Home");
  const clubAwayId = await createClub("Away");
  const seasonId = await createSeason({ startsAt: FIRST_ROUND_STARTS_AT, endsAt: SEASON_ENDS_AT });
  const league = await createLeague({ seasonId, clubIds: [clubHomeId, clubAwayId] });

  for (const [index, date] of [FIRST_ROUND_STARTS_AT, SECOND_ROUND_STARTS_AT].entries()) {
    await createLeagueMatch({
      ...league,
      clubHomeId,
      clubAwayId,
      date,
      leagueRound: index,
      status: "pending",
    });
  }

  return seasonId;
}

test("without a season there is only the time of the server", async () => {
  assert.deepEqual(await get("/game/status"), {
    season: null,
    round: null,
    serverTime: NOW.toISOString(),
  });
});

test("follows the rounds of the season, without a session", async () => {
  const season = { id: await createTwoRoundSeason(), name: "Season" };
  const firstRound = {
    number: 1,
    startsAt: FIRST_ROUND_STARTS_AT.toISOString(),
    endsAt: SECOND_ROUND_STARTS_AT.toISOString(),
  };
  const secondRound = {
    number: 2,
    startsAt: SECOND_ROUND_STARTS_AT.toISOString(),
    endsAt: SEASON_ENDS_AT.toISOString(),
  };

  mock.timers.setTime(FIRST_ROUND_STARTS_AT.getTime() - 1000);
  assert.deepEqual(await get("/game/status"), {
    season,
    round: { ...firstRound, status: "pending" },
    serverTime: "2026-03-09T21:59:59.000Z",
  });

  mock.timers.setTime(NOW.getTime());
  await startDueRound();
  assert.deepEqual((await get("/game/status")).round, { ...firstRound, status: "in_progress" });

  // Late workers: the round is the same until they finish it
  mock.timers.setTime(SECOND_ROUND_STARTS_AT.getTime());
  assert.deepEqual((await get("/game/status")).round, { ...firstRound, status: "in_progress" });
  await finishDueRound();
  assert.deepEqual((await get("/game/status")).round, { ...secondRound, status: "pending" });
  await startDueRound();
  assert.deepEqual((await get("/game/status")).round, { ...secondRound, status: "in_progress" });

  mock.timers.setTime(SEASON_ENDS_AT.getTime());
  await finishDueRound();
  assert.deepEqual(await get("/game/status"), {
    season,
    round: null,
    serverTime: SEASON_ENDS_AT.toISOString(),
  });
});

test("a record has the date of its value, which a tie does not change", async () => {
  const seasonId = await createTwoRoundSeason();
  const { playerId } = await createPlayer();
  const { playerId: otherPlayerId } = await createPlayer();
  const checkHour = (hourKey: string) =>
    db.transaction((transaction) =>
      checkHourSeasonRecordForHourKey({ db: transaction, seasonId, hourKey })
    );
  const readRecord = async () => {
    const { records } = await get(`/seasons/${seasonId}/records`);
    assert.equal(records.length, 1);
    const [{ goals, holders, recordedAt, type }] = records;
    return { goals, holderIds: holders.map(({ id }) => id).sort(), recordedAt, type };
  };

  await redisClient.zadd("leaderboard:v1:hour:2026031010", 3, playerId);
  await checkHour("2026031010");
  const raisedAt = new Date("2026-03-10T16:00:00.000Z");
  mock.timers.setTime(raisedAt.getTime());
  await redisClient.zadd("leaderboard:v1:hour:2026031012", 5, playerId);
  await checkHour("2026031012");
  const record = { goals: 5, recordedAt: raisedAt.toISOString(), type: "hour_goals" };
  assert.deepEqual(await readRecord(), { ...record, holderIds: [playerId] });

  mock.timers.setTime(raisedAt.getTime() + 60 * 60 * 1000);
  await redisClient.zadd("leaderboard:v1:hour:2026031013", 5, otherPlayerId);
  await checkHour("2026031013");
  assert.deepEqual(await readRecord(), {
    ...record,
    holderIds: [playerId, otherPlayerId].sort(),
  });
});

test("the profile of the player has the color of the club", async () => {
  const clubId = await createClub("Home");
  const { userId } = await createPlayer({ clubId });
  const { club } = await get("/players/me", await createSessionCookie(userId));

  assert.deepEqual(club, {
    id: clubId,
    name: "Home",
    logoUrl: null,
    primaryColor: "#ffffff",
    kit: null,
    role: "player",
  });
});
