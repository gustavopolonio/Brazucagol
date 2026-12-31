import assert from "node:assert/strict";
import { test } from "node:test";
import { type ItemLotRow } from "@/repositories/itemLots";
import { buildInventory, takeFromLots } from "@/services/itemLots";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const LATER = new Date(NOW.getTime() + 1);

function buildLot(id: string, quantity: number, expiry: Partial<ItemLotRow> = {}): ItemLotRow {
  return { id, quantity, expiresAt: null, expiresAfterSeasonId: null, ...expiry };
}

test("takes from the first lots, and nothing when they do not have the whole quantity", () => {
  const lots = [buildLot("first", 2), buildLot("second", 3)];
  const take = (quantity: number) =>
    takeFromLots({ lots, quantity })?.map((takenLot) => [takenLot.lot.id, takenLot.quantity]);

  assert.deepEqual(take(1), [["first", 1]]);
  assert.deepEqual(take(2), [["first", 2]]);
  assert.deepEqual(take(5), [
    ["first", 2],
    ["second", 3],
  ]);
  assert.equal(take(6), undefined);
});

test("the inventory has one item with its lots, and the expired ones apart", () => {
  const vip = { itemId: "vip", name: "VIP", type: "vip" as const, durationSeconds: 3600 };
  const inventoryVip = { id: "vip", name: "VIP", type: "vip", durationSeconds: 3600 };
  const toRow = ({ id: _id, ...lot }: ItemLotRow) => ({ ...vip, ...lot });

  const inventory = buildInventory(
    [
      toRow(buildLot("expired", 4, { expiresAt: NOW })),
      toRow(buildLot("dated", 1, { expiresAt: LATER })),
      toRow(buildLot("season", 2, { expiresAfterSeasonId: "season" })),
      toRow(buildLot("purchased", 3)),
    ],
    NOW
  );

  assert.deepEqual(inventory, {
    items: [
      {
        ...inventoryVip,
        quantity: 6,
        lots: [
          { quantity: 1, expiresAt: LATER, expiryType: "fixed_date" },
          { quantity: 2, expiresAt: null, expiryType: "end_of_next_season" },
          { quantity: 3, expiresAt: null, expiryType: "never" },
        ],
      },
    ],
    expiredItems: [
      {
        ...inventoryVip,
        quantity: 4,
        lots: [{ quantity: 4, expiresAt: NOW, expiryType: "fixed_date" }],
      },
    ],
  });
});
