import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createInviteApi } from "./invite-api.ts";

const INVITE = { code: "23456789ABCD", invitedCount: 12, maxRewards: 10, rewardedCount: 10 };

function createTestApi(responseBody: unknown, status = 200) {
  const paths: string[] = [];
  const inviteApi = createInviteApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      paths.push(String(input).replace("http://api.test", ""));
      return Response.json(responseBody, { status });
    },
  }));

  return { inviteApi, paths };
}

test("reads the invite of the player", async () => {
  const { inviteApi, paths } = createTestApi(INVITE);

  assert.deepEqual(await inviteApi.getInvite(), INVITE);
  assert.deepEqual(paths, ["/players/me/invite"]);
});

test("rejects an answer that it cannot read, and keeps the error of the API", async () => {
  for (const responseBody of [null, {}, "invite", { ...INVITE, code: null }, { ...INVITE, code: "" }, { ...INVITE, rewardedCount: "3" }]) {
    await assert.rejects(createTestApi(responseBody).inviteApi.getInvite(), /cannot be read/);
  }

  await assert.rejects(createTestApi({ error: "Player not found." }, 404).inviteApi.getInvite(), ApiError);
});
