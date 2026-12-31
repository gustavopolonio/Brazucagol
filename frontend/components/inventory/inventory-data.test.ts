import assert from "node:assert/strict";
import { test } from "node:test";

import { mockInventoryApi } from "./inventory-data.ts";
import { getVipUseErrorFeedback } from "./inventory-view.ts";

test("the mock data refuses the VIP above the limit and keeps it, and uses the lot that expires first", async () => {
  const { items } = await mockInventoryApi.getPlayerItems();
  const refusal = await mockInventoryApi.consumeVip("vip-15-days", 1).catch((error: unknown) => error);

  assert.match(getVipUseErrorFeedback(refusal).text, /Você já tem VIP ativo demais/);
  assert.deepEqual((await mockInventoryApi.getPlayerItems()).items, items);

  await mockInventoryApi.consumeVip("vip-7-days", 1);
  const usedInventory = await mockInventoryApi.getPlayerItems();
  const [vipItem] = usedInventory.items;

  assert.equal(vipItem.quantity, 1);
  assert.deepEqual(vipItem.lots, items[0].lots.slice(1));

  await mockInventoryApi.consumeVip("vip-1-hour-30-minutes", 1);
  assert.equal((await mockInventoryApi.getPlayerItems()).items.length, items.length - 1);
});
