import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createShareClaimsApi } from "./share-claims-api.ts";

const CLAIM = {
  createdAt: "2026-12-30T18:00:00.000Z",
  id: "claim-id",
  instagramHandle: "craque",
  network: "instagram",
  rejectReason: null,
  reviewedAt: null,
  status: "pending",
};

function createTestApi(responseBody: unknown, status = 200) {
  const requests: string[] = [];
  const shareClaimsApi = createShareClaimsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push(`${init?.method} ${String(input).replace("http://api.test", "")} ${init?.body ?? ""}`.trim());

      return Response.json(responseBody, { status });
    },
  }));

  return { requests, shareClaimsApi };
}

test("reads the claim of the player, in each status, and that there is none", async () => {
  const claims = [
    CLAIM,
    { ...CLAIM, reviewedAt: "2026-12-30T20:00:00.000Z", status: "approved" },
    { ...CLAIM, rejectReason: "Perfil fechado", reviewedAt: "2026-12-30T20:00:00.000Z", status: "rejected" },
    null,
  ];

  for (const claim of claims) {
    const { requests, shareClaimsApi } = createTestApi({ claim });

    assert.deepEqual(await shareClaimsApi.getShareClaim(), claim);
    assert.deepEqual(requests, ["GET /players/me/share-claims"]);
  }
});

test("an answer that cannot be read is a failure, and not a player without a claim", async () => {
  for (const responseBody of [null, {}, [], { claim: {} }, { claim: { ...CLAIM, status: "new" } }, { claim: { ...CLAIM, createdAt: "?" } }]) {
    await assert.rejects(createTestApi(responseBody).shareClaimsApi.getShareClaim(), /cannot be read/);
  }

  await assert.rejects(createTestApi({ error: "Forbidden" }, 403).shareClaimsApi.getShareClaim(), ApiError);
});

test("sends only the handle", async () => {
  const { requests, shareClaimsApi } = createTestApi({ claim: CLAIM }, 201);

  await shareClaimsApi.sendShareClaim("craque");
  assert.deepEqual(requests, ['POST /players/me/share-claims {"instagramHandle":"craque"}']);
});
