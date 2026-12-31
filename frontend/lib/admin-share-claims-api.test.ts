import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createAdminShareClaimsApi, MAX_REJECT_REASON_LENGTH } from "./admin-share-claims-api.ts";
import { ApiError, createApiClient } from "./api-client.ts";

const CLAIM = {
  createdAt: "2026-12-30T18:00:00.000Z",
  id: "claim-id",
  instagramHandle: "craque",
  player: { id: "player-id", isDeleted: false, name: "Craque" },
  rejectReason: null,
  reviewedAt: null,
  status: "pending",
};

function createTestApi(responseBody?: unknown, status = 200) {
  const requests: string[] = [];
  const adminShareClaimsApi = createAdminShareClaimsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push(`${init?.method} ${String(input).replace("http://api.test", "")} ${init?.body ?? ""}`.trim());

      return responseBody === undefined ? new Response(null, { status: 204 }) : Response.json(responseBody, { status });
    },
  }));

  return { adminShareClaimsApi, requests };
}

test("asks only for the claims that wait for an admin", async () => {
  const { adminShareClaimsApi, requests } = createTestApi({
    claims: [CLAIM, { ...CLAIM, player: null }, { ...CLAIM, status: "new" }, null],
    limit: 20,
    page: 1,
    total: 30,
  });

  assert.deepEqual(await adminShareClaimsApi.getPendingShareClaims(20), { hasMore: true, items: [CLAIM] });
  assert.deepEqual(requests, ["GET /admin/share-claims?limit=20&page=1&status=pending"]);
  await assert.rejects(createTestApi({}).adminShareClaimsApi.getPendingShareClaims(20));
});

test("an approval has no body, and says when the reward had already been given", async () => {
  for (const isRepeated of [false, true]) {
    const { adminShareClaimsApi, requests } = createTestApi({ isRepeated });

    assert.deepEqual(await adminShareClaimsApi.approveShareClaim("../claim"), { isRepeated });
    assert.deepEqual(requests, ["POST /admin/share-claims/..%2Fclaim/approve"]);
  }
});

test("a rejection sends the reason, and the refusal of the API is kept", async () => {
  const { adminShareClaimsApi, requests } = createTestApi();
  await adminShareClaimsApi.rejectShareClaim("claim-id", "Perfil fechado");
  assert.deepEqual(requests, ['POST /admin/share-claims/claim-id/reject {"reason":"Perfil fechado"}']);

  await assert.rejects(
    createTestApi({ error: "share_claim_not_pending" }, 409).adminShareClaimsApi.rejectShareClaim("claim-id", "Motivo"),
    (error) => error instanceof ApiError && error.status === 409,
  );
});

test("the limit of the reason is the one of the backend", () => {
  const source = readFileSync(new URL("../../backend/src/routes/adminShareClaims.ts", import.meta.url), "utf8");

  assert.ok(source.includes(`.max(${MAX_REJECT_REASON_LENGTH})`));
});
