import assert from "node:assert/strict";
import { test } from "node:test";

import { createAchievementsApi } from "./achievements-api.ts";
import { ApiError, createApiClient } from "./api-client.ts";

const UNLOCKED = {
  code: "first_goal",
  description: "Marque seu primeiro gol.",
  iconKey: "first_goal",
  isUnlocked: true,
  name: "Primeiro gol",
  unlockedAt: "2026-12-28T22:30:00.000Z",
};
const LOCKED = { ...UNLOCKED, code: "goals_100", isUnlocked: false, name: "Artilheiro", unlockedAt: null };

function createTestApi(responseBody: unknown, status = 200) {
  const urls: string[] = [];
  const achievementsApi = createAchievementsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      urls.push(String(input));
      return Response.json(responseBody, { status });
    },
  }));

  return { achievementsApi, urls };
}

test("reads the locked and the unlocked achievements in the order of the server", async () => {
  const { achievementsApi, urls } = createTestApi({ achievements: [LOCKED, UNLOCKED] });

  assert.deepEqual(await achievementsApi.getAchievements(), [LOCKED, UNLOCKED]);
  assert.deepEqual(urls, ["http://api.test/achievements"]);
});

test("an empty list is not an error", async () => {
  assert.deepEqual(await createTestApi({ achievements: [] }).achievementsApi.getAchievements(), []);
});

test("leaves out the achievements that it cannot read", async () => {
  const unreadableAchievements = [
    null,
    "achievement",
    {},
    { ...UNLOCKED, code: 1 },
    { ...UNLOCKED, name: null },
    { ...UNLOCKED, description: undefined },
    { ...UNLOCKED, iconKey: null },
    { ...UNLOCKED, isUnlocked: "true" },
    { ...UNLOCKED, unlockedAt: undefined },
    { ...UNLOCKED, unlockedAt: "yesterday" },
  ];

  assert.deepEqual(
    await createTestApi({ achievements: [...unreadableAchievements, LOCKED] }).achievementsApi.getAchievements(),
    [LOCKED],
  );
  await assert.rejects(
    createTestApi({ achievements: unreadableAchievements }).achievementsApi.getAchievements(),
    /cannot be read/,
  );
});

test("rejects an answer without the list", async () => {
  for (const responseBody of [null, [], {}, "text", { achievements: null }, { achievements: {} }]) {
    await assert.rejects(createTestApi(responseBody).achievementsApi.getAchievements(), /without the list/);
  }
});

test("keeps the error of the API", async () => {
  await assert.rejects(createTestApi({ error: "Forbidden" }, 403).achievementsApi.getAchievements(), ApiError);
});
