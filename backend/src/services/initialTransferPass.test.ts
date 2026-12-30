import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import type { Transaction } from "@/lib/drizzle";

const PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const TRANSFER_PASS_ITEM_ID = "22222222-2222-4222-8222-222222222222";
const transaction = {} as Transaction;

let transferPassItem: { id: string } | null;
let grantInitialTransferPass: (typeof import("@/services/initialTransferPass"))["grantInitialTransferPass"];
const itemSearches: unknown[] = [];
const itemIncreases: unknown[] = [];

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  mockModule("../repositories/storeItemsRepository.ts", {
    getStoreItemByTypeAndDurationSeconds: async (search: unknown) => {
      itemSearches.push(search);
      return transferPassItem;
    },
  });
  mockModule("../repositories/playerItemsRepository.ts", {
    upsertPlayerItemQuantityIncrease: async (increase: unknown) => {
      itemIncreases.push(increase);
    },
  });

  ({ grantInitialTransferPass } = await import("@/services/initialTransferPass"));
});

beforeEach(() => {
  itemSearches.length = 0;
  itemIncreases.length = 0;
});

test("gives one transfer pass and returns its item id", async () => {
  transferPassItem = { id: TRANSFER_PASS_ITEM_ID };

  const freeTransferPass = await grantInitialTransferPass({ transaction, playerId: PLAYER_ID });

  assert.deepEqual(freeTransferPass, { isGranted: true, itemId: TRANSFER_PASS_ITEM_ID });
  assert.deepEqual(itemSearches, [
    { db: transaction, itemType: "transfer_pass", durationSeconds: null },
  ]);
  assert.deepEqual(itemIncreases, [
    {
      db: transaction,
      playerId: PLAYER_ID,
      itemId: TRANSFER_PASS_ITEM_ID,
      quantityToIncrease: 1,
    },
  ]);
});

test("gives nothing and says so when the store has no transfer pass item", async () => {
  transferPassItem = null;

  const freeTransferPass = await grantInitialTransferPass({ transaction, playerId: PLAYER_ID });

  assert.deepEqual(freeTransferPass, { isGranted: false, itemId: null });
  assert.deepEqual(itemIncreases, []);
});
