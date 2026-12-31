import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createInventoryApi } from "./inventory-api.ts";

const VIP_LOTS = [
  { expiresAt: "2027-01-29T12:00:00.000Z", expiryType: "fixed_date", quantity: 1 },
  { expiresAt: null, expiryType: "end_of_next_season", quantity: 1 },
];
const VIP_ITEM = { durationSeconds: 604_800, id: "vip-id", lots: VIP_LOTS, name: "VIP 7 dias", quantity: 2, type: "vip" };
const TRANSFER_PASS_ITEM = {
  durationSeconds: null,
  id: "pass-id",
  lots: [{ expiresAt: null, expiryType: "never", quantity: 1 }],
  name: "Passe",
  quantity: 1,
  type: "transfer_pass",
};

function createTestApi(responseBody: unknown, status = 200) {
  const requests: { body: unknown; method: string | undefined; url: string }[] = [];
  const inventoryApi = createInventoryApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({ body: init?.body, method: init?.method, url: String(input) });
      return Response.json(responseBody, { status });
    },
  }));

  return { inventoryApi, requests };
}

test("reads the items of the player, and the expired ones apart", async () => {
  const { inventoryApi, requests } = createTestApi({ expiredItems: [VIP_ITEM], items: [VIP_ITEM, TRANSFER_PASS_ITEM] });

  assert.deepEqual(await inventoryApi.getPlayerItems(), {
    expiredItems: [VIP_ITEM],
    items: [VIP_ITEM, TRANSFER_PASS_ITEM],
  });
  assert.deepEqual(requests, [{ body: undefined, method: "GET", url: "http://api.test/players/items" }]);
});

test("leaves out the items that it cannot read", async () => {
  const { inventoryApi } = createTestApi({
    expiredItems: [null, TRANSFER_PASS_ITEM],
    items: [
      null,
      "vip",
      {},
      { ...VIP_ITEM, type: "unknown" },
      { ...VIP_ITEM, quantity: "2" },
      { ...VIP_ITEM, name: null },
      { ...VIP_ITEM, durationSeconds: "604800" },
      { ...VIP_ITEM, lots: undefined },
      { ...VIP_ITEM, lots: [...VIP_LOTS, { ...VIP_LOTS[0], expiryType: "unknown" }] },
      VIP_ITEM,
    ],
  });

  assert.deepEqual(await inventoryApi.getPlayerItems(), { expiredItems: [TRANSFER_PASS_ITEM], items: [VIP_ITEM] });
});

test("rejects an answer without the two lists of items", async () => {
  for (const responseBody of [null, [], {}, "items", { items: null }, { items: {} }, { items: [VIP_ITEM] }, { expiredItems: [] }]) {
    await assert.rejects(createTestApi(responseBody).inventoryApi.getPlayerItems(), /without the list/);
  }
});

test("consumes the chosen quantity and reads when the VIP ends", async () => {
  const { inventoryApi, requests } = createTestApi({
    itemId: "vip-id",
    newVipExpiresAt: "2027-01-05T12:00:00.000Z",
    playerId: "player-id",
    quantityConsumed: 2,
    remainingQuantity: 0,
  });

  assert.deepEqual(await inventoryApi.consumeVip("vip-id", 2), new Date("2027-01-05T12:00:00.000Z"));
  assert.deepEqual(requests, [{
    body: '{"itemId":"vip-id","quantity":2}',
    method: "POST",
    url: "http://api.test/players/items/vip/consume",
  }]);
});

test("an accepted VIP without a readable date is not an error", async () => {
  for (const responseBody of [null, [], {}, { newVipExpiresAt: null }, { newVipExpiresAt: "soon" }]) {
    assert.equal(await createTestApi(responseBody).inventoryApi.consumeVip("vip-id", 1), null);
  }
});

test("keeps the error of the API", async () => {
  const { inventoryApi } = createTestApi({ error: "Player not found." }, 404);

  await assert.rejects(inventoryApi.getPlayerItems(), ApiError);
  await assert.rejects(inventoryApi.consumeVip("vip-id", 1), ApiError);
});
