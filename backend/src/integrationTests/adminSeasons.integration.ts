import { importWithoutStartingWorker, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { and, asc, eq } from "drizzle-orm";
import Fastify, { type FastifyInstance, type InjectOptions } from "fastify";
import {
  clubDivisionMovements,
  clubs,
  competitionClubs,
  competitions,
  cupRounds,
  leagueStandings,
  matches,
  seasons,
  users,
} from "@/db/schema";
import { createPlayer, createSessionCookie } from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { adminRoutes } from "@/plugins/adminRoutes";
import { errorHandler } from "@/plugins/errorHandler";
import { processLeaguePrizes } from "@/services/clubPrizesService";

const { startDueRound } = await importWithoutStartingWorker(
  () => import("@/workers/matchLifecycleWorker")
);
const { runSeasonRolloverWorkerOnce } = await importWithoutStartingWorker(
  () => import("@/workers/seasonRolloverWorker")
);

const NOW = new Date("2026-03-10T15:30:00.000Z");
const FIRST_ROUND = "2026-03-20T22:00:00.000Z"; // 19:00 in São Paulo
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const LEAGUE_ROUNDS = 38;
const CUP_ROUNDS_WITH_80_CLUBS = 7;
const SEASON_ROUNDS = LEAGUE_ROUNDS + 2 * CUP_ROUNDS_WITH_80_CLUBS;
const LEAGUE_MATCHES = 4 * 380;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let fastify: FastifyInstance;
let adminUserId: string;
let adminCookie: string;
let clubIds: string[];

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(adminRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  [{ adminUserId }] = await db
    .insert(users)
    .values({ name: "Admin", email: "admin@throwaway.test", role: "admin" })
    .returning({ adminUserId: users.id });
  adminCookie = await createSessionCookie(adminUserId);
  const createdClubs = await db
    .insert(clubs)
    .values(
      Array.from({ length: 80 }, (_, index) => ({
        name: `Club ${index}`,
        primaryColor: "#ffffff",
        secondaryColor: "#000000",
      }))
    )
    .returning({ id: clubs.id });
  clubIds = createdClubs.map((club) => club.id);
});

function daysAfterFirstRound(days: number): string {
  return new Date(new Date(FIRST_ROUND).getTime() + days * DAY_IN_MILLISECONDS).toISOString();
}

async function post(
  url: string,
  payload: InjectOptions["payload"],
  cookie: string | null = adminCookie
) {
  const response = await fastify.inject({
    method: "POST",
    url,
    payload,
    headers: cookie ? { cookie } : {},
  });

  return { status: response.statusCode, body: response.body ? response.json() : null };
}

async function postOk(url: string, payload: InjectOptions["payload"], expectedStatus = 201) {
  const { status, body } = await post(url, payload);
  assert.equal(status, expectedStatus, JSON.stringify(body));
  return body;
}

async function assertRefused(
  url: string,
  payload: InjectOptions["payload"],
  expectedStatus: number,
  expectedError: string
) {
  const { status, body } = await post(url, payload);
  assert.deepEqual([status, body.error], [expectedStatus, expectedError], JSON.stringify(body));
  assert.equal(typeof body.message, "string");
}

async function listSeasons() {
  const response = await fastify.inject({
    method: "GET",
    url: "/admin/seasons",
    headers: { cookie: adminCookie },
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().seasons;
}

async function createSeason(name: string, skipRollover = false): Promise<string> {
  return (await postOk("/admin/seasons", { name, skipRollover })).id;
}

async function createSeasonWithCompetitions(name: string, skipRollover = false): Promise<string> {
  const seasonId = await createSeason(name, skipRollover);
  await postOk(`/admin/seasons/${seasonId}/leagues`, { confirm: true });
  await postOk(`/admin/seasons/${seasonId}/cups`, { name: "Copa do Brasil", confirm: true });
  await postOk(`/admin/seasons/${seasonId}/cups`, { name: "Copa Brazuca", confirm: true });
  return seasonId;
}

async function countSeasonMatches(seasonId: string) {
  const seasonMatches = await db
    .select({ date: matches.date })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(competitions.seasonId, seasonId));
  return {
    total: seasonMatches.length,
    dated: seasonMatches.filter((match) => match.date).length,
  };
}

test("a league preview saves nothing and its divisions create exactly the same calendar", async () => {
  const seasonId = await createSeason("2025/2026");
  const url = `/admin/seasons/${seasonId}/leagues`;

  const preview = await postOk(url, { dryRun: true }, 200);

  assert.deepEqual([preview.dryRun, preview.id], [true, null]);
  assert.deepEqual(
    preview.divisions.map(({ number, name, clubIds: divisionClubIds, rounds }) => [
      number,
      name,
      divisionClubIds.length,
      rounds.length,
      rounds[0].matches.length,
    ]),
    ["A", "B", "C", "D"].map((letter, index) => [index + 1, `Série ${letter}`, 20, 38, 10])
  );
  assert.deepEqual(
    preview.divisions.flatMap((division) => division.clubIds).sort(),
    [...clubIds].sort()
  );
  assert.equal((await db.select().from(competitions)).length, 0);
  assert.equal((await db.select().from(matches)).length, 0);

  const league = await postOk(url, {
    divisionClubIds: preview.divisions.map((division) => division.clubIds),
    confirm: true,
  });

  assert.deepEqual([league.dryRun, league.divisions], [false, preview.divisions]);
  const describeMatch = (round: number, homeClubId: string, awayClubId: string) =>
    `${round}:${homeClubId}:${awayClubId}`;
  const savedMatches = await db.select().from(matches).where(eq(matches.competitionId, league.id));
  assert.equal(savedMatches.length, LEAGUE_MATCHES);
  assert.deepEqual(
    savedMatches
      .map((match) => describeMatch(match.leagueRound, match.clubHomeId, match.clubAwayId))
      .sort(),
    preview.divisions
      .flatMap(({ rounds }) => rounds)
      .flatMap(({ leagueRound, matches: roundMatches }) =>
        roundMatches.map((match) => describeMatch(leagueRound, match.homeClubId, match.awayClubId))
      )
      .sort()
  );
  assert.equal((await db.select().from(leagueStandings)).length, 80);
  assert.equal((await db.select().from(competitionClubs)).length, 80);
});

test("a cup preview saves nothing and its draw creates exactly the same bracket", async () => {
  const seasonId = await createSeason("2025/2026");
  const url = `/admin/seasons/${seasonId}/cups`;

  const preview = await postOk(url, { name: "Copa Brazuca", dryRun: true }, 200);

  assert.deepEqual(
    preview.rounds.map(({ slug, stage, matches: roundMatches }) => [
      slug,
      stage,
      roundMatches.length,
    ]),
    [
      ["round_of_128", 6, 16],
      ["round_of_64", 5, 32],
      ["round_of_32", 4, 16],
      ["round_of_16", 3, 8],
      ["quarterfinal", 2, 4],
      ["semifinal", 1, 2],
      ["final", 0, 1],
    ]
  );
  assert.equal((await db.select().from(competitions)).length, 0);
  assert.equal((await db.select().from(cupRounds)).length, 2, "the rounds of the fixtures");

  const cup = await postOk(url, { name: "Copa Brazuca", clubIds: preview.clubIds, confirm: true });

  assert.deepEqual([cup.clubIds, cup.rounds], [preview.clubIds, preview.rounds]);
  const firstRoundMatches = await db
    .select({ homeClubId: matches.clubHomeId, awayClubId: matches.clubAwayId })
    .from(matches)
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .where(and(eq(matches.competitionId, cup.id), eq(cupRounds.stage, 6)))
    .orderBy(asc(matches.bracketPosition));
  assert.deepEqual(
    firstRoundMatches,
    preview.rounds[0].matches.map(({ homeClubId, awayClubId }) => ({ homeClubId, awayClubId }))
  );
  assert.equal((await db.select().from(matches)).length, 79);
});

test("starting a season gives one day to each round, as in the preview", async () => {
  const seasonId = await createSeasonWithCompetitions("2025/2026");
  const url = `/admin/seasons/${seasonId}/start`;
  const [draftSeason] = await listSeasons();
  assert.deepEqual(
    [draftSeason.status, draftSeason.startsAt, draftSeason.nextSeasonId],
    ["draft", null, null]
  );
  assert.deepEqual(
    draftSeason.competitions.map(({ name, status }) => [name, status]),
    [
      ["Copa Brazuca", "draft"],
      ["Copa do Brasil", "draft"],
      ["Liga Brazucagol", "draft"],
    ]
  );

  // Any hour of the day gives the round of that day in São Paulo
  const startsAt = "2026-03-20T10:00:00-03:00";
  const preview = await postOk(url, { startsAt, dryRun: true }, 200);

  assert.deepEqual(
    preview.rounds.map(({ number, date }) => [number, date]),
    Array.from({ length: SEASON_ROUNDS }, (_, index) => [index + 1, daysAfterFirstRound(index)])
  );
  assert.deepEqual(
    [preview.startsAt, preview.endsAt],
    [FIRST_ROUND, daysAfterFirstRound(SEASON_ROUNDS)]
  );
  assert.deepEqual(
    preview.rounds.slice(-2).map(({ cupRound }) => cupRound.slug),
    ["final", "final"]
  );
  assert.equal((await countSeasonMatches(seasonId)).dated, 0);
  assert.equal((await listSeasons())[0].startsAt, null);

  const calendar = await postOk(url, { startsAt, confirm: true }, 200);

  assert.deepEqual({ ...calendar, dryRun: true }, preview);
  const { total, dated } = await countSeasonMatches(seasonId);
  assert.deepEqual([total, dated], [LEAGUE_MATCHES + 2 * 79, total]);
  const [scheduledSeason] = await listSeasons();
  assert.deepEqual(
    [scheduledSeason.status, scheduledSeason.startsAt, scheduledSeason.endsAt],
    ["scheduled", preview.startsAt, preview.endsAt]
  );
  await assertRefused(
    `/admin/seasons/${seasonId}/cups`,
    { name: "Copa Brazuca", confirm: true },
    409,
    "season_already_scheduled"
  );

  // It can still be moved
  const movedCalendar = await postOk(url, { startsAt: daysAfterFirstRound(5), confirm: true }, 200);
  assert.equal(movedCalendar.rounds[0].date, daysAfterFirstRound(5));

  await db
    .update(matches)
    .set({ date: NOW })
    .where(eq(matches.date, new Date(daysAfterFirstRound(5))));
  assert.ok((await startDueRound()).matchesCount > 0);
  assert.equal((await listSeasons())[0].status, "in_progress");
  await assertRefused(url, { startsAt, confirm: true }, 409, "season_rounds_already_started");
  await assertRefused(
    `/admin/seasons/${seasonId}/cancel-start`,
    { confirm: true },
    409,
    "season_rounds_already_started"
  );
});

test("a start can be cancelled before the first round", async () => {
  const seasonId = await createSeasonWithCompetitions("2025/2026");
  const url = `/admin/seasons/${seasonId}/cancel-start`;
  await assertRefused(url, { confirm: true }, 409, "season_not_scheduled");
  await postOk(`/admin/seasons/${seasonId}/start`, { startsAt: FIRST_ROUND, confirm: true }, 200);

  assert.equal((await post(url, { confirm: true })).status, 204);

  assert.equal((await countSeasonMatches(seasonId)).dated, 0);
  const [season] = await listSeasons();
  assert.deepEqual([season.status, season.startsAt, season.endsAt], ["draft", null, null]);
  await postOk(`/admin/seasons/${seasonId}/start`, { startsAt: FIRST_ROUND, confirm: true }, 200);
});

test("wrong seasons, clubs and dates are refused without saving anything", async () => {
  const seasonId = await createSeason("2025/2026");
  const leaguesUrl = `/admin/seasons/${seasonId}/leagues`;
  const cupsUrl = `/admin/seasons/${seasonId}/cups`;
  const startUrl = `/admin/seasons/${seasonId}/start`;
  const divisionClubIds = [0, 20, 40, 60].map((start) => clubIds.slice(start, start + 20));
  const refuseLeague = (divisions: string[][], status = 400, error = "invalid_clubs") =>
    assertRefused(leaguesUrl, { divisionClubIds: divisions, confirm: true }, status, error);

  await assertRefused("/admin/seasons", { name: "2025/2027" }, 400, "invalid_season_name");
  await assertRefused("/admin/seasons", { name: "2025/2026" }, 409, "season_name_taken");
  await assertRefused(
    startUrl,
    { startsAt: FIRST_ROUND, confirm: true },
    409,
    "season_without_single_league"
  );
  await refuseLeague(divisionClubIds.slice(0, 3));
  await refuseLeague([divisionClubIds[0].slice(1), ...divisionClubIds.slice(1)]);
  await refuseLeague([divisionClubIds[1], ...divisionClubIds.slice(1)]);
  await refuseLeague([[UNKNOWN_ID, ...divisionClubIds[0].slice(1)], ...divisionClubIds.slice(1)]);
  for (const cupClubIds of [[], [clubIds[0]], [clubIds[0], clubIds[0]], [clubIds[0], UNKNOWN_ID]]) {
    const payload = { name: "Copa do Brasil", clubIds: cupClubIds, confirm: true };
    await assertRefused(cupsUrl, payload, 400, "invalid_clubs");
  }
  await assertRefused(cupsUrl, { name: "Other cup", confirm: true }, 400, "ValidationError");
  for (const action of ["leagues", "start", "rollover", "cancel-start", "cups"]) {
    const url = `/admin/seasons/${UNKNOWN_ID}/${action}`;
    const payload = {
      ...(action === "cups" ? { name: "Copa do Brasil" } : {}),
      ...(action === "start" ? { startsAt: FIRST_ROUND } : {}),
    };
    await assertRefused(url, payload, 400, "ValidationError"); // Without confirm
    await assertRefused(url, { ...payload, confirm: true }, 404, "season_not_found");
  }
  assert.equal((await db.select().from(competitions)).length, 0);

  await db.update(clubs).set({ deletedAt: NOW }).where(eq(clubs.id, clubIds[0]));
  await assertRefused(leaguesUrl, { dryRun: true }, 409, "unexpected_clubs_count");
  await refuseLeague(divisionClubIds);
  await db.update(clubs).set({ deletedAt: null });

  await postOk(leaguesUrl, { divisionClubIds, confirm: true });
  await assertRefused(leaguesUrl, { confirm: true }, 409, "season_already_has_league");
  await postOk(cupsUrl, { name: "Copa do Brasil", confirm: true });
  await assertRefused(
    cupsUrl,
    { name: "Copa do Brasil", confirm: true },
    409,
    "season_already_has_cup"
  );
  // The round of today only starts at 19:00, so today is still accepted
  await assertRefused(
    startUrl,
    { startsAt: "2026-03-09T12:00:00Z", confirm: true },
    400,
    "start_in_past"
  );
  await postOk(startUrl, { startsAt: NOW.toISOString(), dryRun: true }, 200);
});

test("no season created by hand takes a name that a rollover needs without the flag", async () => {
  await createSeason("2026/2027");

  // The one before it would be stopped by it, the others would stop a rollover now or later
  for (const name of ["2025/2026", "2024/2025", "2027/2028", "2028/2029", "2030/2031"]) {
    await assertRefused("/admin/seasons", { name }, 409, "season_would_block_rollover");
    await assertRefused("/seasons", { seasonName: name }, 409, "season_would_block_rollover");
  }
  assert.equal((await listSeasons()).length, 1);

  await createSeason("2025/2026", true);
  await postOk("/seasons", { seasonName: "2028/2029", skipRollover: true });
  assert.equal((await listSeasons()).length, 3);
});

test("two seasons are never played at the same time, and skipping a rollover is explicit", async () => {
  const firstSeasonId = await createSeasonWithCompetitions("2025/2026");
  await postOk(
    `/admin/seasons/${firstSeasonId}/start`,
    { startsAt: FIRST_ROUND, confirm: true },
    200
  );
  const secondSeasonId = await createSeasonWithCompetitions("2027/2028", true);
  const url = `/admin/seasons/${secondSeasonId}/start`;
  const afterFirstSeason = daysAfterFirstRound(SEASON_ROUNDS);

  await assertRefused(
    url,
    { startsAt: afterFirstSeason, confirm: true },
    409,
    "season_would_block_rollover"
  );
  for (const startsAt of [daysAfterFirstRound(SEASON_ROUNDS - 1), daysAfterFirstRound(-1)]) {
    await assertRefused(
      url,
      { startsAt, skipRollover: true, confirm: true },
      409,
      "season_dates_overlap"
    );
  }
  assert.equal((await countSeasonMatches(secondSeasonId)).dated, 0);
  await postOk(url, { startsAt: afterFirstSeason, skipRollover: true, confirm: true }, 200);
});

test("the manual rollover creates the next season once, after a preview", async () => {
  const seasonId = await createSeasonWithCompetitions("2025/2026");
  const url = `/admin/seasons/${seasonId}/rollover`;
  await assertRefused(url, { dryRun: true }, 409, "season_not_ended");
  await postOk(`/admin/seasons/${seasonId}/start`, { startsAt: FIRST_ROUND, confirm: true }, 200);
  await assertRefused(url, { confirm: true }, 409, "season_not_ended");
  const seasonEndsAt = daysAfterFirstRound(SEASON_ROUNDS);
  mock.timers.setTime(new Date(seasonEndsAt).getTime());
  adminCookie = await createSessionCookie(adminUserId); // The first session has expired
  await assertRefused(url, { confirm: true }, 409, "matches_not_finished");
  await db.update(matches).set({ status: "finished" });
  await assertRefused(url, { confirm: true }, 409, "rewards_not_paid");
  await processLeaguePrizes(seasonId); // Without goals, there is no other reward to pay

  const preview = await postOk(url, { dryRun: true }, 200);

  assert.deepEqual(preview, {
    dryRun: true,
    seasonId: null,
    seasonName: "2026/2027",
    startsAt: daysAfterFirstRound(SEASON_ROUNDS + 1),
    endsAt: daysAfterFirstRound(2 * SEASON_ROUNDS + 1),
  });
  assert.equal((await listSeasons()).length, 1);
  assert.equal((await db.select().from(clubDivisionMovements)).length, 0);

  const [firstResult, secondResult] = await Promise.all([
    post(url, { confirm: true }),
    post(url, { confirm: true }),
    runSeasonRolloverWorkerOnce(),
  ]);

  const [nextSeason, previousSeason] = await listSeasons();
  for (const { status, body } of [firstResult, secondResult]) {
    assert.ok(
      (status === 201 && body.seasonId === nextSeason.id) ||
        (status === 409 &&
          body.error === "already_rolled_over" &&
          body.nextSeasonId === nextSeason.id),
      JSON.stringify(body)
    );
  }
  assert.equal((await db.select().from(seasons)).length, 2);
  assert.deepEqual(
    [previousSeason.status, previousSeason.nextSeasonId, nextSeason.status, nextSeason.name],
    ["finished", nextSeason.id, "scheduled", "2026/2027"]
  );
  assert.equal(nextSeason.competitions.length, 3);
  // Two ahead of the first season: it would stop the rollover of the season just created
  await assertRefused("/admin/seasons", { name: "2027/2028" }, 409, "season_would_block_rollover");
  assert.equal((await db.select().from(clubDivisionMovements)).length, 24);
});

test("requests at the same time create one season, one league and one cup", async () => {
  const sendTwice = async (url: string, payload: InjectOptions["payload"]) => {
    const results = await Promise.all([post(url, payload), post(url, payload)]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
    return results.find(({ status }) => status === 201).body;
  };

  const season = await sendTwice("/admin/seasons", { name: "2025/2026" });
  await sendTwice(`/admin/seasons/${season.id}/leagues`, { confirm: true });
  await sendTwice(`/admin/seasons/${season.id}/cups`, { name: "Copa do Brasil", confirm: true });

  assert.equal((await listSeasons())[0].competitions.length, 2);
});

test("every route is a 401 without a session and a 403 for a player", async () => {
  const seasonId = await createSeason("2025/2026");
  const { userId } = await createPlayer();
  const playerCookie = await createSessionCookie(userId);
  const urls = [
    "/admin/seasons",
    ...["leagues", "cups", "start", "cancel-start", "rollover"].map(
      (action) => `/admin/seasons/${seasonId}/${action}`
    ),
  ];

  for (const url of urls) {
    assert.equal((await post(url, { confirm: true }, null)).status, 401, url);
    assert.deepEqual(await post(url, { confirm: true }, playerCookie), {
      status: 403,
      body: { error: "Forbidden" },
    });
  }
  const listResponse = await fastify.inject({
    method: "GET",
    url: "/admin/seasons",
    headers: { cookie: playerCookie },
  });
  assert.equal(listResponse.statusCode, 403);
});
