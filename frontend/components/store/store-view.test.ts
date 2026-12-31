import assert from "node:assert/strict";
import { test } from "node:test";

import type { CoinStoreItem, StoreCatalogItem } from "../../lib/store-api.ts";
import { getStoreItemDescription } from "./store-utils.ts";
import { getAffordableQuantity, getMissingCoinsText, groupStoreItems, toPurchaseRow } from "./store-view.ts";

const TRANSFER_PASS: CoinStoreItem = {
  coinPrice: 35_000,
  durationSeconds: null,
  id: "pass-id",
  name: "Passe de transferência",
  realMoneyPriceCents: 499,
  type: "transfer_pass",
};
const VIP: StoreCatalogItem = {
  ...TRANSFER_PASS,
  coinPrice: null,
  durationSeconds: 86_400,
  id: "vip-id",
  name: "VIP - 1 dia",
  type: "vip",
};

test("groups the items by type, and shows the types that it does not know too", () => {
  const renameItem = { ...VIP, id: "rename-id", type: "rename" };

  assert.deepEqual(groupStoreItems([renameItem, TRANSFER_PASS, VIP]), [
    { group: "vip", items: [VIP] },
    { group: "transfer_pass", items: [TRANSFER_PASS] },
    { group: "other", items: [renameItem] },
  ]);
  assert.deepEqual(groupStoreItems([]), []);
});

test("tells how many coins are missing", () => {
  assert.equal(getMissingCoinsText(TRANSFER_PASS, 35_000), null);
  assert.equal(getMissingCoinsText(TRANSFER_PASS, 34_999), "Moedas insuficientes: falta 1 moeda.");
  assert.equal(getMissingCoinsText(TRANSFER_PASS, 0), "Moedas insuficientes: faltam 35.000 moedas.");
});

test("limits the quantity to what the coins can pay", () => {
  assert.equal(getAffordableQuantity(TRANSFER_PASS, 34_999), 0);
  assert.equal(getAffordableQuantity(TRANSFER_PASS, 70_000), 2);
  assert.equal(getAffordableQuantity({ ...TRANSFER_PASS, coinPrice: 0 }, 10), 1);
});

test("shows what a purchase cost, in the time of Brasília", () => {
  const purchase = {
    id: "purchase-id",
    name: "Passe de transferência",
    paymentMethod: "coins",
    purchasedAt: "2026-12-20T02:30:00.000Z",
    quantity: 2,
    unitPrice: 35_000,
  } as const;
  const row = toPurchaseRow(purchase);

  assert.equal(row.title, "Passe de transferência x2");
  assert.equal(row.priceText, "70.000 moedas");
  assert.match(row.dateText, /19\/12\/2026.*23:30/);
  assert.match(
    toPurchaseRow({ ...purchase, paymentMethod: "real_money", quantity: 1, unitPrice: 1_299 }).priceText,
    /R\$\s12,99/,
  );
});

test("describes the items without hiding a part of the duration", () => {
  const cases: [number | null, RegExp][] = [
    [86_400, /1 dia\.$/],
    [604_800, /7 dias\.$/],
    [129_600, /36 horas\.$/],
    [900, /15 minutos\.$/],
    [null, /^Inclui 1 VIP\.$/],
  ];

  for (const [durationSeconds, text] of cases) {
    assert.match(getStoreItemDescription({ durationSeconds, type: "vip" }) ?? "", text);
  }

  assert.equal(getStoreItemDescription({ type: "rename" }), null);
});
