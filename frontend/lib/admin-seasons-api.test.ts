import assert from "node:assert/strict";
import { test } from "node:test";

import { createAdminSeasonsApi, type SeasonDeletion } from "./admin-seasons-api.ts";
import { ApiError, createApiClient } from "./api-client.ts";

const CUP_RULES = { prizes: [{ coins: 100, vipQuantity: 2 }], repeatInNextSeason: false, usesSquads: true };
const LEAGUE = {
  cupRules: null,
  finishedMatches: 0,
  id: "league-id",
  name: "Campeonato Brasileiro",
  status: "draft",
  totalMatches: 1520,
  type: "league",
};
const CUP = { ...LEAGUE, cupRules: CUP_RULES, id: "cup-id", name: "Copa de Verão", totalMatches: 3, type: "cup" };
const SEASON = {
  competitions: [LEAGUE, CUP],
  endsAt: null,
  id: "season-id",
  name: "2026/2027",
  nextSeasonId: null,
  startsAt: null,
  status: "draft",
};
const START = { skipRollover: false, startsAt: new Date("2027-01-10T22:00:00.000Z") };

function createTestApi(responseBody?: unknown, status = 200) {
  const requests: string[] = [];
  const adminSeasonsApi = createAdminSeasonsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push(`${init?.method} ${String(input).replace("http://api.test", "")} ${init?.body ?? ""}`.trim());

      return responseBody === undefined ? new Response(null, { status: 204 }) : Response.json(responseBody, { status });
    },
  }));

  return { adminSeasonsApi, requests };
}

test("reads the seasons with their competitions, and leaves out the ones that it cannot read", async () => {
  const startedSeason = { ...SEASON, endsAt: "2027-03-10T22:00:00.000Z", startsAt: "2027-01-10T22:00:00.000Z", status: "in_progress" };
  const { adminSeasonsApi, requests } = createTestApi({
    seasons: [
      SEASON,
      startedSeason,
      { ...SEASON, status: "paused" },
      { ...SEASON, startsAt: "tomorrow" },
      { ...SEASON, competitions: [LEAGUE, { ...CUP, cupRules: null }] },
      null,
    ],
    total: 6,
  });

  assert.deepEqual(await adminSeasonsApi.getLatestSeasons(20), { hasMore: false, items: [SEASON, startedSeason] });
  assert.deepEqual(requests, ["GET /admin/seasons?limit=20&page=1"]);
});

test("every preview sends dryRun and never confirm", async () => {
  const league = createTestApi({ divisions: [{ clubIds: ["a", "b"], name: "Série A", rounds: [{ matches: [{}] }, { matches: [{}] }] }] });
  assert.deepEqual(await league.adminSeasonsApi.previewLeague("season-id"), {
    divisions: [{ clubIds: ["a", "b"], matchesCount: 2, name: "Série A", roundsCount: 2 }],
  });

  const cupPreview = {
    ...CUP_RULES,
    clubIds: ["a", "b"],
    name: "Copa de Verão",
    rounds: [
      {
        matches: [{ awayClubId: "b", awayFromMatchIndex: null, homeClubId: "a", homeFromMatchIndex: null }],
        slug: "final",
      },
    ],
  };
  const cup = createTestApi(cupPreview);
  assert.deepEqual(await cup.adminSeasonsApi.previewCup("season-id", { name: "Copa de Verão", prizes: [] }), cupPreview);

  const cupRules = createTestApi({ ...CUP_RULES, id: "cup-id" });
  await cupRules.adminSeasonsApi.previewCupRules("season-id", "cup-id", { usesSquads: true });

  const start = createTestApi({
    endsAt: "2027-01-11T22:00:00.000Z",
    rounds: [
      { competition: { id: "league-id", name: "Liga", type: "league" }, cupRound: null, date: "2027-01-10T22:00:00.000Z", leagueRound: 1 },
    ],
    startsAt: "2027-01-10T22:00:00.000Z",
  });
  await start.adminSeasonsApi.previewStart("season-id", START);

  const rollover = createTestApi({ endsAt: "2028-01-11T22:00:00.000Z", seasonName: "2027/2028", startsAt: "2027-06-10T22:00:00.000Z" });
  await rollover.adminSeasonsApi.previewRollover("season-id");

  assert.deepEqual(
    [league, cup, cupRules, start, rollover].flatMap(({ requests }) => requests),
    [
      'POST /admin/seasons/season-id/leagues {"dryRun":true}',
      'POST /admin/seasons/season-id/cups {"name":"Copa de Verão","prizes":[],"dryRun":true}',
      'PATCH /admin/seasons/season-id/cups/cup-id {"usesSquads":true,"dryRun":true}',
      'POST /admin/seasons/season-id/start {"skipRollover":false,"startsAt":"2027-01-10T22:00:00.000Z","dryRun":true}',
      'POST /admin/seasons/season-id/rollover {"dryRun":true}',
    ],
  );
});

test("the league and the cup are created with the clubs of the preview, in the same order", async () => {
  const { adminSeasonsApi, requests } = createTestApi({ id: "cup-id" });

  await adminSeasonsApi.createLeague("season-id", {
    divisions: [
      { clubIds: ["b", "a"], matchesCount: 2, name: "Série A", roundsCount: 2 },
      { clubIds: ["d", "c"], matchesCount: 2, name: "Série B", roundsCount: 2 },
    ],
  });
  assert.equal(await adminSeasonsApi.createCup("season-id", { clubIds: ["b", "a"], name: "Copa do Brasil" }), "cup-id");

  assert.deepEqual(requests, [
    'POST /admin/seasons/season-id/leagues {"confirm":true,"divisionClubIds":[["b","a"],["d","c"]]}',
    'POST /admin/seasons/season-id/cups {"clubIds":["b","a"],"name":"Copa do Brasil","confirm":true}',
  ]);
});

test("the other actions send confirm, except the creation of a season", async () => {
  const { adminSeasonsApi, requests } = createTestApi();

  await adminSeasonsApi.createSeason("2026/2027", true);
  await adminSeasonsApi.editCupRules("season-id", "../cup", { repeatInNextSeason: true });
  await adminSeasonsApi.startSeason("season-id", { ...START, skipRollover: true });
  await adminSeasonsApi.cancelSeasonStart("season-id");
  await adminSeasonsApi.rolloverSeason("season-id");

  assert.deepEqual(requests, [
    'POST /admin/seasons {"name":"2026/2027","skipRollover":true}',
    'PATCH /admin/seasons/season-id/cups/..%2Fcup {"repeatInNextSeason":true,"confirm":true}',
    'POST /admin/seasons/season-id/start {"skipRollover":true,"startsAt":"2027-01-10T22:00:00.000Z","confirm":true}',
    'POST /admin/seasons/season-id/cancel-start {"confirm":true}',
    'POST /admin/seasons/season-id/rollover {"confirm":true}',
  ]);
});

test("a season, its league and its cups are deleted in their own addresses, after a preview", async () => {
  const deletions: SeasonDeletion[] = [
    { seasonId: "season-id", type: "season" },
    { competitionId: "league-id", seasonId: "season-id", type: "league" },
    { competitionId: "cup-id", seasonId: "season-id", type: "cup" },
  ];
  const { adminSeasonsApi, requests } = createTestApi({ competitions: [LEAGUE, CUP], name: "Copa", totalMatches: 3 });

  assert.equal((await adminSeasonsApi.previewDeletion(deletions[0])).length, 2);
  assert.equal((await adminSeasonsApi.previewDeletion(deletions[1])).length, 1);

  for (const deletion of deletions) {
    await adminSeasonsApi.deleteDraft(deletion);
  }

  assert.deepEqual(requests, [
    'DELETE /admin/seasons/season-id {"dryRun":true}',
    'DELETE /admin/seasons/season-id/leagues/league-id {"dryRun":true}',
    'DELETE /admin/seasons/season-id {"confirm":true}',
    'DELETE /admin/seasons/season-id/leagues/league-id {"confirm":true}',
    'DELETE /admin/seasons/season-id/cups/cup-id {"confirm":true}',
  ]);
});

test("an answer that cannot be read is a failure, not an empty preview", async () => {
  for (const responseBody of [null, {}, { competitions: "text", divisions: [{}], rounds: [{}] }]) {
    const { adminSeasonsApi } = createTestApi(responseBody);

    await assert.rejects(adminSeasonsApi.getLatestSeasons(20));
    await assert.rejects(adminSeasonsApi.previewLeague("season-id"));
    await assert.rejects(adminSeasonsApi.previewCup("season-id", { name: "Copa do Brasil" }));
    await assert.rejects(adminSeasonsApi.previewCupRules("season-id", "cup-id", { usesSquads: true }));
    await assert.rejects(adminSeasonsApi.previewStart("season-id", START));
    await assert.rejects(adminSeasonsApi.previewRollover("season-id"));
    await assert.rejects(adminSeasonsApi.previewDeletion({ seasonId: "season-id", type: "season" }));
  }
});

test("keeps the refusal of the API", async () => {
  const { adminSeasonsApi } = createTestApi({ error: "season_not_ended", message: "The season has not ended yet." }, 409);

  await assert.rejects(adminSeasonsApi.previewRollover("season-id"), (error) => error instanceof ApiError && error.status === 409);
});
