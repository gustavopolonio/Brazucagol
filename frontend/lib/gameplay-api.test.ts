import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createGameplayApi } from "./gameplay-api.ts";

function createTestApi(respond: () => Response) {
  const urls: string[] = [];
  const apiClient = createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      urls.push(String(input));
      return respond();
    },
  });

  return { api: createGameplayApi(apiClient), urls };
}

test("reads the cooldowns, the coins and the match of the logged player", async () => {
  const cooldowns = {
    isAutoGoalActive: true,
    isVipActive: false,
    remainingMilliseconds: { free_kick: 0, penalty: 1, trail: 2 },
  };
  const cooldownsTest = createTestApi(() => Response.json(cooldowns));
  const coinsTest = createTestApi(() => Response.json({ coins: 25 }));
  const matchTest = createTestApi(() => Response.json({ id: "match-1" }));

  assert.deepEqual(await cooldownsTest.api.getCooldowns(), cooldowns);
  assert.equal(await coinsTest.api.getCoins(), 25);
  assert.deepEqual(await matchTest.api.getCurrentMatch(), { id: "match-1" });
  assert.deepEqual(
    [...cooldownsTest.urls, ...coinsTest.urls, ...matchTest.urls],
    ["http://api.test/players/me/cooldowns", "http://api.test/players/coins", "http://api.test/matches/current"],
  );
});

test("no match is an answer, but a failure is not", async () => {
  const withoutMatch = createTestApi(() => Response.json({ error: "No current or next match found." }, { status: 404 }));
  const failing = createTestApi(() => Response.json({ error: "InternalServerError" }, { status: 500 }));

  assert.equal(await withoutMatch.api.getCurrentMatch(), null);
  await assert.rejects(failing.api.getCurrentMatch(), ApiError);
});
