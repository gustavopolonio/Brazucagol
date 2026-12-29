import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createGameDataApi } from "./game-data-api.ts";

const LEVEL = { iconUrl: "level-2", id: 2, name: "Sub-8", requiredTotalGoals: 50 };
const PLAYER = { id: "player-id", level: 2, name: "Canhotinha10" };
const CLUB = { id: "club-id", logoUrl: "https://crests.test/club.png", name: "Aurora Paulista" };
const RANKING_ENTRY = { club: CLUB, player: PLAYER, position: 1, totalGoals: 812 };

function createTestApi(responseBody: unknown, status = 200) {
  const requests: { method: string | undefined; url: string }[] = [];
  const gameDataApi = createGameDataApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({ method: init?.method, url: String(input) });
      return Response.json(responseBody, { status });
    },
  }));

  return { gameDataApi, requests };
}

test("reads the levels", async () => {
  const { gameDataApi, requests } = createTestApi({ levels: [LEVEL] });

  assert.deepEqual(await gameDataApi.getLevels(), [LEVEL]);
  assert.deepEqual(requests, [{ method: "GET", url: "http://api.test/levels" }]);
});

test("reads the 100 best players of all time, with or without a club or its crest", async () => {
  const ranking = [
    RANKING_ENTRY,
    { ...RANKING_ENTRY, club: { ...CLUB, logoUrl: null }, position: 2 },
    { ...RANKING_ENTRY, club: null, position: 3 },
  ];
  const { gameDataApi, requests } = createTestApi({ ranking });

  assert.deepEqual(await gameDataApi.getAllTimeRanking(), ranking);
  assert.deepEqual(requests, [{ method: "GET", url: "http://api.test/rankings/all-time?limit=100" }]);
});

test("an empty list is not an error", async () => {
  assert.deepEqual(await createTestApi({ levels: [] }).gameDataApi.getLevels(), []);
  assert.deepEqual(await createTestApi({ ranking: [] }).gameDataApi.getAllTimeRanking(), []);
});

test("leaves out the levels that it cannot read", async () => {
  const unreadableLevels = [
    null,
    "level",
    {},
    { ...LEVEL, id: "2" },
    { ...LEVEL, name: null },
    { ...LEVEL, iconUrl: undefined },
    { ...LEVEL, requiredTotalGoals: "50" },
  ];

  assert.deepEqual(await createTestApi({ levels: [...unreadableLevels, LEVEL] }).gameDataApi.getLevels(), [LEVEL]);
  await assert.rejects(createTestApi({ levels: unreadableLevels }).gameDataApi.getLevels(), /cannot be read/);
});

test("leaves out the players of the ranking that it cannot read", async () => {
  const unreadableEntries = [
    null,
    "player",
    {},
    { ...RANKING_ENTRY, position: null },
    { ...RANKING_ENTRY, totalGoals: "812" },
    { ...RANKING_ENTRY, player: null },
    { ...RANKING_ENTRY, player: { ...PLAYER, id: 1 } },
    { ...RANKING_ENTRY, player: { ...PLAYER, name: null } },
    { ...RANKING_ENTRY, player: { ...PLAYER, level: "2" } },
    { ...RANKING_ENTRY, club: undefined },
    { ...RANKING_ENTRY, club: { ...CLUB, name: null } },
    { ...RANKING_ENTRY, club: { ...CLUB, logoUrl: 1 } },
  ];
  const { gameDataApi } = createTestApi({ ranking: [...unreadableEntries, RANKING_ENTRY] });

  assert.deepEqual(await gameDataApi.getAllTimeRanking(), [RANKING_ENTRY]);
  await assert.rejects(
    createTestApi({ ranking: unreadableEntries }).gameDataApi.getAllTimeRanking(),
    /cannot be read/,
  );
});

test("rejects an answer without the list", async () => {
  for (const responseBody of [null, [], {}, "text", { levels: null, ranking: null }, { levels: {}, ranking: {} }]) {
    const { gameDataApi } = createTestApi(responseBody);

    await assert.rejects(gameDataApi.getLevels(), /without the list/);
    await assert.rejects(gameDataApi.getAllTimeRanking(), /without the list/);
  }
});

test("keeps the error of the API", async () => {
  const { gameDataApi } = createTestApi({ error: "InternalServerError", message: "Unexpected error" }, 500);

  await assert.rejects(gameDataApi.getLevels(), ApiError);
  await assert.rejects(gameDataApi.getAllTimeRanking(), ApiError);
});
