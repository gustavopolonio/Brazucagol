import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createCompetitionsApi } from "./competitions-api.ts";

const CLUB = { id: "club-id", logoUrl: "https://crests.test/club.png", name: "Aurora Paulista" };
const OTHER_CLUB = { id: "other-club-id", logoUrl: null, name: "Serra Azul" };
const SEASON = {
  endsAt: "2027-02-03T22:00:00.000Z",
  id: "season-id",
  name: "2026/2027",
  startsAt: "2026-12-10T22:00:00.000Z",
};
const CURRENT_ROUND = {
  competitions: [],
  endsAt: "2026-12-29T22:00:00.000Z",
  number: 17,
  season: { id: "season-id", name: "2026/2027" },
  startsAt: "2026-12-28T22:00:00.000Z",
  status: "in_progress",
};
const LEAGUE_MATCH = {
  awayClub: OTHER_CLUB,
  awayGoals: 2,
  date: "2026-12-12T22:00:00.000Z",
  homeClub: CLUB,
  homeGoals: 3,
  id: "league-match-id",
  leagueRound: 0,
  status: "finished",
};
const CUP_MATCH = {
  away: {
    club: null,
    fromMatch: { awayClub: null, homeClub: CLUB, matchNumber: 1, roundSlug: "semifinal", side: "B" },
  },
  awayGoals: 0,
  date: null,
  home: { club: CLUB, fromMatch: null },
  homeGoals: 0,
  id: "cup-match-id",
  isThirdPlace: false,
  matchNumber: 1,
  side: "A",
  status: "pending",
  winnerClub: null,
};
const STANDING = {
  clubId: "club-id",
  clubLogoUrl: null,
  clubName: "Aurora Paulista",
  defeats: 1,
  draws: 2,
  goalsAgainst: 10,
  goalsFor: 14,
  matchesPlayed: 6,
  points: 11,
  position: 1,
  wins: 3,
};
const RECORD = {
  goals: 48,
  holders: [{ club: CLUB, id: "player-id", name: "Canhotinha10" }],
  recordedAt: "2026-12-29T23:00:05.000Z",
  type: "hour_goals",
};

function createTestApi(responseBody: unknown, status = 200) {
  const urls: string[] = [];
  const competitionsApi = createCompetitionsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      urls.push(String(input));
      return Response.json(responseBody, { status });
    },
  }));

  return { competitionsApi, urls };
}

type CompetitionsApi = ReturnType<typeof createTestApi>["competitionsApi"];

/** Every endpoint that answers with a list, and an answer with the given entries. */
const listEndpoints: {
  buildResponse: (entries: unknown) => unknown;
  entry: object;
  expectedEntry?: object;
  name: string;
  read: (competitionsApi: CompetitionsApi) => Promise<unknown>;
  unreadableEntries: unknown[];
  url: string;
}[] = [
  {
    buildResponse: (seasons) => ({ limit: 100, page: 1, seasons, total: 1 }),
    entry: SEASON,
    name: "seasons",
    read: (competitionsApi) => competitionsApi.getSeasons(),
    unreadableEntries: [
      { ...SEASON, id: 1 },
      { ...SEASON, name: null },
      { ...SEASON, startsAt: "soon" },
      { ...SEASON, endsAt: undefined },
    ],
    url: "http://api.test/seasons?limit=100",
  },
  {
    buildResponse: (records) => ({ records }),
    entry: RECORD,
    name: "season records",
    read: (competitionsApi) => competitionsApi.getSeasonRecords("season-id"),
    unreadableEntries: [
      { ...RECORD, type: "minute_goals" },
      { ...RECORD, goals: "48" },
      { ...RECORD, holders: null },
      { ...RECORD, recordedAt: null },
      { ...RECORD, holders: [{ club: null, id: "player-id", name: null }] },
    ],
    url: "http://api.test/seasons/season-id/records",
  },
  {
    buildResponse: (divisions) => ({ divisions, id: "league-id", name: "Liga Brazucagol" }),
    entry: { name: "Série A", number: 1, standings: [STANDING] },
    name: "standings",
    read: (competitionsApi) => competitionsApi.getLeagueStandings("league-id"),
    unreadableEntries: [
      { name: "Série A", number: "1", standings: [STANDING] },
      { name: "Série A", number: 1 },
      { name: "Série A", number: 1, standings: [{ ...STANDING, points: null }] },
    ],
    url: "http://api.test/competitions/league-id/standings",
  },
  {
    buildResponse: (matches) => ({ id: "league-id", name: "Liga Brazucagol", rounds: [{ matches, round: 0 }] }),
    entry: LEAGUE_MATCH,
    name: "league matches",
    read: (competitionsApi) => competitionsApi.getLeagueMatches("league-id", 2),
    unreadableEntries: [
      { ...LEAGUE_MATCH, homeClub: undefined },
      { ...LEAGUE_MATCH, awayClub: null },
      { ...LEAGUE_MATCH, status: "postponed" },
      { ...LEAGUE_MATCH, date: "tomorrow" },
      { ...LEAGUE_MATCH, leagueRound: null },
      { ...LEAGUE_MATCH, homeGoals: "3" },
    ],
    url: "http://api.test/leagues/league-id/matches?divisionNumber=2",
  },
  {
    buildResponse: (brackets) => ({ brackets, id: "cup-id", name: "Copa do Brasil" }),
    entry: { key: "final", matchesSideA: [CUP_MATCH], matchesSideB: [], name: "Final", stage: 0, totalClubs: 2 },
    expectedEntry: { matches: [CUP_MATCH], slug: "final", totalClubs: 2 },
    name: "cup rounds",
    read: (competitionsApi) => competitionsApi.getCupRounds("cup-id"),
    unreadableEntries: [
      { key: "final", matchesSideA: [CUP_MATCH], totalClubs: 2 },
      { key: null, matchesSideA: [CUP_MATCH], matchesSideB: [], totalClubs: 2 },
      { key: "final", matchesSideA: [{ ...CUP_MATCH, side: "C" }], matchesSideB: [], totalClubs: 2 },
      { key: "final", matchesSideA: [{ ...CUP_MATCH, home: null }], matchesSideB: [], totalClubs: 2 },
      { key: "final", matchesSideA: [{ ...CUP_MATCH, winnerClub: undefined }], matchesSideB: [], totalClubs: 2 },
      { key: "final", matchesSideA: [{ ...CUP_MATCH, away: { club: null } }], matchesSideB: [], totalClubs: 2 },
    ],
    url: "http://api.test/cups/cup-id/bracket",
  },
];

for (const { buildResponse, entry, expectedEntry = entry, name, read, unreadableEntries, url } of listEndpoints) {
  test(`reads the ${name}`, async () => {
    const { competitionsApi, urls } = createTestApi(buildResponse([entry]));

    assert.deepEqual(await read(competitionsApi), [expectedEntry]);
    assert.deepEqual(urls, [url]);
  });

  test(`leaves out what it cannot read of the ${name}`, async () => {
    const entries = [null, "text", 1, {}, ...unreadableEntries];

    assert.deepEqual(await read(createTestApi(buildResponse([...entries, entry])).competitionsApi), [expectedEntry]);

    for (const unreadableEntry of entries) {
      await assert.rejects(read(createTestApi(buildResponse([unreadableEntry])).competitionsApi), /read|without/);
    }
  });

  test(`rejects an answer without the ${name}`, async () => {
    for (const responseBody of [null, [], {}, "text", buildResponse(null), buildResponse({})]) {
      await assert.rejects(read(createTestApi(responseBody).competitionsApi), /without the list|cannot be read/);
    }
  });

  test(`keeps the error of the API for the ${name}`, async () => {
    await assert.rejects(read(createTestApi({ error: "InternalServerError" }, 500).competitionsApi), ApiError);
  });
}

test("reads the current season and the current round", async () => {
  assert.deepEqual(await createTestApi(SEASON).competitionsApi.getCurrentSeason(), SEASON);
  assert.deepEqual(await createTestApi(CURRENT_ROUND).competitionsApi.getCurrentRound(), CURRENT_ROUND);
});

test("a season without a schedule has no dates", async () => {
  const season = { ...SEASON, endsAt: null, startsAt: null };

  assert.deepEqual(await createTestApi({ seasons: [season] }).competitionsApi.getSeasons(), [season]);
});

test("404 means that there is nothing yet", async () => {
  const { competitionsApi } = createTestApi({ error: "No matches found for this cup." }, 404);

  assert.equal(await competitionsApi.getCurrentSeason(), null);
  assert.equal(await competitionsApi.getCurrentRound(), null);
  assert.deepEqual(await competitionsApi.getLeagueMatches("league-id", 1), []);
  assert.deepEqual(await competitionsApi.getCupRounds("cup-id"), []);
});

test("rejects a current season and a current round that it cannot read", async () => {
  for (const responseBody of [null, [], "text", {}, { ...SEASON, startsAt: 1 }]) {
    await assert.rejects(createTestApi(responseBody).competitionsApi.getCurrentSeason(), /cannot be read/);
  }

  for (const responseBody of [
    null,
    [],
    {},
    { ...CURRENT_ROUND, number: "17" },
    { ...CURRENT_ROUND, season: null },
    { ...CURRENT_ROUND, startsAt: null },
    { ...CURRENT_ROUND, status: "paused" },
  ]) {
    await assert.rejects(createTestApi(responseBody).competitionsApi.getCurrentRound(), /cannot be read/);
  }
});

test("reads the competitions of a season", async () => {
  const cup = { id: "cup-id", name: "Copa do Brasil", usesSquads: false };
  const squadCup = { id: "squad-cup-id", name: "Copa Verão", usesSquads: true };
  const league = { divisions: [{ name: "Série A", number: 1 }], id: "league-id", name: "Liga Brazucagol" };
  const { competitionsApi, urls } = createTestApi({
    cups: [null, cup, { id: "unknown-cup-id", name: "Copa sem regra" }, squadCup],
    leagues: [{ id: "league-id", name: "Liga Brazucagol" }, league],
  });

  assert.deepEqual(await competitionsApi.getSeasonCompetitions("season-id"), {
    cups: [cup, squadCup],
    leagues: [league],
  });
  assert.deepEqual(urls, ["http://api.test/seasons/season-id/competitions"]);
  assert.deepEqual(await createTestApi({ cups: [], leagues: [] }).competitionsApi.getSeasonCompetitions("season-id"), {
    cups: [],
    leagues: [],
  });

  for (const responseBody of [null, {}, { cups: [] }, { cups: [null], leagues: [] }, { cups: [], leagues: [null] }]) {
    await assert.rejects(createTestApi(responseBody).competitionsApi.getSeasonCompetitions("season-id"));
  }
});
