import assert from "node:assert/strict";
import { test } from "node:test";

import { createAccountApi } from "./account-api.ts";
import { ApiError, createApiClient } from "./api-client.ts";

function createTestApi(response: Response) {
  const requests: (string | undefined)[][] = [];
  const accountApi = createAccountApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push([init?.method, String(input), init?.credentials]);
      return response;
    },
  }));

  return { accountApi, requests };
}

test("deletes the account of the session", async () => {
  const { accountApi, requests } = createTestApi(new Response(null, { status: 204 }));

  assert.equal(await accountApi.deleteAccount(), undefined);
  assert.deepEqual(requests, [["DELETE", "http://api.test/users", "include"]]);
});

test("keeps the errors of the API", async () => {
  const { accountApi } = createTestApi(Response.json({ error: "Unauthorized" }, { status: 401 }));

  await assert.rejects(accountApi.deleteAccount(), (error) => error instanceof ApiError && error.status === 401);
});
