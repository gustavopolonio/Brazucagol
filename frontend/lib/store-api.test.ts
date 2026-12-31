import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createStoreApi, isSoldForCoins } from "./store-api.ts";

const TRANSFER_PASS = {
  coinPriceCents: 35_000,
  durationSeconds: null,
  id: "pass-id",
  name: "Passe de transferência",
  pricingType: "coins_and_real_money",
  realMoneyPriceCents: 499,
  type: "transfer_pass",
};
const VIP = {
  coinPriceCents: null,
  durationSeconds: 86_400,
  id: "vip-id",
  name: "VIP - 1 dia",
  pricingType: "real_money_only",
  realMoneyPriceCents: 499,
  type: "vip",
};
const PURCHASE = {
  id: "purchase-id",
  name: "Passe de transferência",
  paymentMethod: "coins",
  purchasedAt: "2026-12-20T12:00:00.000Z",
  quantity: 1,
  unitPrice: 35_000,
};

function createTestApi(responseBody: unknown, status = 200) {
  const requests: { body: unknown; method: string | undefined; path: string }[] = [];
  const storeApi = createStoreApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        method: init?.method,
        path: String(input).replace("http://api.test", ""),
      });
      return Response.json(responseBody, { status });
    },
  }));

  return { requests, storeApi };
}

test("reads the items on sale with the prices of the server", async () => {
  const newItem = { ...VIP, coinPriceCents: 10, id: "new-id", realMoneyPriceCents: null, type: "rename" };
  const { requests, storeApi } = createTestApi({ items: [VIP, TRANSFER_PASS, newItem] });
  const items = await storeApi.getItems();

  assert.deepEqual(items.map(({ coinPrice, id, realMoneyPriceCents }) => [id, coinPrice, realMoneyPriceCents]), [
    ["vip-id", null, 499],
    ["pass-id", 35_000, 499],
    ["new-id", 10, null],
  ]);
  assert.deepEqual(items.map(isSoldForCoins), [false, true, true]);
  assert.deepEqual(requests, [{ body: undefined, method: "GET", path: "/store/items" }]);
});

test("leaves out the items that it cannot read, and rejects when none can be read", async () => {
  const unreadableItems = [
    null,
    "vip",
    { ...VIP, id: 1 },
    { ...VIP, name: null },
    { ...VIP, durationSeconds: "86400" },
    { ...VIP, realMoneyPriceCents: "499" },
    { ...VIP, realMoneyPriceCents: null },
    { ...TRANSFER_PASS, coinPriceCents: -1 },
    { ...TRANSFER_PASS, coinPriceCents: undefined },
  ];

  assert.equal((await createTestApi({ items: [...unreadableItems, VIP] }).storeApi.getItems()).length, 1);
  assert.deepEqual(await createTestApi({ items: [] }).storeApi.getItems(), []);
  await assert.rejects(createTestApi({ items: unreadableItems }).storeApi.getItems(), /cannot be read/);
  await assert.rejects(createTestApi({}).storeApi.getItems(), /without the list/);
});

test("reads the coins of the player", async () => {
  const { requests, storeApi } = createTestApi({ coins: 42_800 });

  assert.equal(await storeApi.getCoins(), 42_800);
  assert.equal(requests[0].path, "/players/coins");

  for (const responseBody of [null, {}, { coins: "42800" }, { coins: 1.5 }]) {
    await assert.rejects(createTestApi(responseBody).storeApi.getCoins(), /without the coins/);
  }
});

test("reads the purchases of the player", async () => {
  const { requests, storeApi } = createTestApi({ purchases: [PURCHASE, { ...PURCHASE, purchasedAt: "ontem" }] });

  assert.deepEqual(await storeApi.getPurchases(), [PURCHASE]);
  assert.equal(requests[0].path, "/players/purchases");
  assert.deepEqual(await createTestApi({ purchases: [] }).storeApi.getPurchases(), []);
  await assert.rejects(createTestApi({ purchases: [null] }).storeApi.getPurchases(), /cannot be read/);
});

test("buys with the coins of the player, and keeps the error of the API", async () => {
  const { requests, storeApi } = createTestApi({ playerId: "player-id" }, 201);
  await storeApi.buyItem("pass-id", 2);
  assert.deepEqual(requests, [
    { body: { quantity: 2, storeItemId: "pass-id" }, method: "POST", path: "/store/purchases" },
  ]);

  await assert.rejects(
    createTestApi({ error: "Player does not have enough coins." }, 402).storeApi.buyItem("pass-id", 1),
    (error) => error instanceof ApiError && error.serverMessage === "Player does not have enough coins.",
  );
});
