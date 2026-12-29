import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { isSessionRefusal, limitSessionRefusals, watchSessionRefusals } from "./session-refusal.ts";

test("tells a refused session from a refusal of the chat", () => {
  const cases: [number, string | null, boolean][] = [
    [401, "Unauthorized", true],
    [403, "Forbidden", true],
    [403, null, true],
    [403, "muted", false],
    [403, "not_in_club", false],
    [429, "rate_limited", false],
    [500, null, false],
  ];

  for (const [status, serverMessage, isRefusal] of cases) {
    assert.equal(isSessionRefusal(new ApiError({ serverMessage, status })), isRefusal);
  }

  assert.equal(isSessionRefusal(new Error("Other")), false);
});

test("refused requests reload the session once in ten seconds", async () => {
  let currentTimestamp = 1_000;
  let refusalCount = 0;
  const reportSessionRefusal = limitSessionRefusals(
    () => (refusalCount += 1),
    () => currentTimestamp,
  );
  const client = watchSessionRefusals(
    createApiClient({
      baseUrl: "http://api.test",
      fetchImplementation: async () => Response.json({ error: "Unauthorized" }, { status: 401 }),
    }),
    reportSessionRefusal,
  );

  await Promise.allSettled([client.get("/a"), client.post("/b"), client.patch("/c")]);
  // The profile has its own client, and the same limit.
  reportSessionRefusal();
  currentTimestamp += 9_999;
  await assert.rejects(client.get("/a"), ApiError);
  assert.equal(refusalCount, 1);

  currentTimestamp += 1;
  await assert.rejects(client.get("/a"), ApiError);
  assert.equal(refusalCount, 2);
});
