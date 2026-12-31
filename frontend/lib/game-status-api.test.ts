import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createGameStatusApi } from "./game-status-api.ts";

const ROUND = {
  endsAt: "2026-12-31T22:00:00.000Z",
  number: 19,
  startsAt: "2026-12-30T22:00:00.000Z",
  status: "in_progress",
};
const RESPONSE = {
  round: ROUND,
  season: { id: "season-id", name: "2026/2027" },
  serverTime: "2026-12-31T12:00:00.000Z",
};

function createTestApi(responseBody: unknown, status = 200) {
  const urls: string[] = [];
  const gameStatusApi = createGameStatusApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      urls.push(String(input));
      return Response.json(responseBody, { status });
    },
  }));

  return { gameStatusApi, urls };
}

test("reads the season, the round and the time of the server", async () => {
  const { gameStatusApi, urls } = createTestApi(RESPONSE);

  assert.deepEqual(await gameStatusApi.getGameStatus(), RESPONSE);
  assert.deepEqual(urls, ["http://api.test/game/status"]);
});

test("there may be no round and no season", async () => {
  for (const response of [{ ...RESPONSE, round: null }, { ...RESPONSE, round: null, season: null }]) {
    assert.deepEqual(await createTestApi(response).gameStatusApi.getGameStatus(), response);
  }
});

test("rejects a status that it cannot read", async () => {
  for (const response of [
    null,
    "text",
    {},
    { ...RESPONSE, serverTime: undefined },
    { ...RESPONSE, serverTime: 1_800_000_000 },
    { ...RESPONSE, season: undefined },
    { ...RESPONSE, season: { id: "season-id" } },
    { ...RESPONSE, round: undefined },
    { ...RESPONSE, round: { ...ROUND, number: "19" } },
    { ...RESPONSE, round: { ...ROUND, status: "paused" } },
    { ...RESPONSE, round: { ...ROUND, startsAt: null } },
    { ...RESPONSE, round: { ...ROUND, endsAt: "tomorrow" } },
  ]) {
    await assert.rejects(createTestApi(response).gameStatusApi.getGameStatus(), /cannot be read/);
  }
});

test("keeps the error of the API", async () => {
  await assert.rejects(createTestApi({ error: "InternalServerError" }, 500).gameStatusApi.getGameStatus(), ApiError);
});
