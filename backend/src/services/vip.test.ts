import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const NOW_MILLISECONDS = Date.parse("2026-03-10T15:30:00.000Z");
const HOUR_IN_MILLISECONDS = 60 * 60 * 1000;
const PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const HOUR_VIP_ID = "hour-vip";

const capCooldowns = mock.fn(async (_playerId: string) => {});
let vipExpiresAt: Date | null;
let itemQuantity: number;
let vipItemHours: number;
let vipService: typeof import("@/services/vip");

before(async () => {
  mock.method(console, "log", () => {});
  mockModule("../env/index.ts", {
    env: { COOLDOWN_STANDARD_SECONDS: 600, COOLDOWN_VIP_SECONDS: 300 },
  });
  mockModule("../lib/drizzle.ts", {
    db: { transaction: (runTransaction: (db: object) => Promise<unknown>) => runTransaction({}) },
  });
  mockModule("../repositories/itemUsageLogsRepository.ts", {
    insertPlayerItemUsageLog: async () => {},
  });
  mockModule("../repositories/playerItemsRepository.ts", {
    listPlayerItemLotsForUpdate: async () => [
      { id: "expired-lot", quantity: 9, expiresAt: new Date(), expiresAfterSeasonId: null },
      { id: "lot", quantity: itemQuantity, expiresAt: null, expiresAfterSeasonId: null },
    ],
    decrementPlayerItemLot: async ({ quantityToDecrease }: { quantityToDecrease: number }) => {
      itemQuantity -= quantityToDecrease;
      return { quantity: itemQuantity };
    },
  });
  mockModule("../repositories/playerRepository.ts", {
    getPlayerVipForUpdate: async () => ({ id: PLAYER_ID, vipExpiresAt }),
    updatePlayerVipExpiresAt: async (update: { vipExpiresAt: Date }) => {
      vipExpiresAt = update.vipExpiresAt;
      return { id: PLAYER_ID, vipExpiresAt };
    },
  });
  mockModule("../repositories/storeItemsRepository.ts", {
    getStoreItemById: async ({ storeItemId }: { storeItemId: string }) =>
      storeItemId === HOUR_VIP_ID
        ? { id: HOUR_VIP_ID, type: "vip", durationSeconds: vipItemHours * 3600 }
        : { id: storeItemId, type: "transfer_pass", durationSeconds: null },
  });
  mockModule("./achievements.ts", { unlockAchievement: async () => {} });
  mockModule("./gameplayPresenceStore.ts", { capCooldownsForActiveVip: capCooldowns });

  vipService = await import("@/services/vip");
});

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: NOW_MILLISECONDS });
  capCooldowns.mock.resetCalls();
  vipExpiresAt = null;
  itemQuantity = 5;
  vipItemHours = 1;
});

afterEach(() => {
  mock.timers.reset();
});

function getVipHoursFromNow(): number {
  return (vipExpiresAt.getTime() - NOW_MILLISECONDS) / HOUR_IN_MILLISECONDS;
}

test("without an active VIP the time starts now", async () => {
  for (const inactiveVip of [null, new Date(NOW_MILLISECONDS - 1), new Date(NOW_MILLISECONDS)]) {
    vipExpiresAt = inactiveVip;
    await vipService.consumeVipItem({ playerId: PLAYER_ID, itemId: HOUR_VIP_ID });
    assert.equal(getVipHoursFromNow(), 1);
  }
});

test("with an active VIP the time is added to it", async () => {
  await vipService.consumeVipItem({ playerId: PLAYER_ID, itemId: HOUR_VIP_ID });
  mock.timers.setTime(NOW_MILLISECONDS + HOUR_IN_MILLISECONDS / 2);

  const result = await vipService.consumeVipItem({ playerId: PLAYER_ID, itemId: HOUR_VIP_ID });

  assert.equal(getVipHoursFromNow(), 2);
  assert.deepEqual(result, {
    playerId: PLAYER_ID,
    itemId: HOUR_VIP_ID,
    quantityConsumed: 1,
    remainingQuantity: 3,
    newVipExpiresAt: vipExpiresAt,
  });
});

test("several items, or all of them, are used at once", async () => {
  const consume = (quantity: number | "all") =>
    vipService.consumeMultipleVipItems({ playerId: PLAYER_ID, itemId: HOUR_VIP_ID, quantity });

  await consume(2);
  assert.deepEqual([getVipHoursFromNow(), itemQuantity], [2, 3]);

  await consume("all");
  assert.deepEqual([getVipHoursFromNow(), itemQuantity], [5, 0]);
});

test("the running cooldowns are capped after the activation", async () => {
  await vipService.consumeVipItem({ playerId: PLAYER_ID, itemId: HOUR_VIP_ID });

  assert.deepEqual(
    capCooldowns.mock.calls.map((call) => call.arguments),
    [[PLAYER_ID]]
  );
});

test("refuses invalid quantities, missing items and items that are not a VIP", async () => {
  const consume = (itemId: string, quantity: number) =>
    vipService.consumeMultipleVipItems({ playerId: PLAYER_ID, itemId, quantity });

  await assert.rejects(consume(HOUR_VIP_ID, 0), /positive integer/);
  await assert.rejects(consume(HOUR_VIP_ID, 1.5), /positive integer/);
  await assert.rejects(consume(HOUR_VIP_ID, 6), /does not have enough/);
  await assert.rejects(consume("transfer-pass", 1), /not a VIP item/);

  assert.equal(vipExpiresAt, null);
  assert.equal(itemQuantity, 5);
  assert.equal(capCooldowns.mock.callCount(), 0);
});

test("up to 21 days can be active, and an activation that goes above is refused whole", async () => {
  const activate15Days = () =>
    vipService.consumeVipItem({ playerId: PLAYER_ID, itemId: HOUR_VIP_ID });
  const activeDays = (days: number, extraMilliseconds = 0) =>
    new Date(NOW_MILLISECONDS + days * 24 * HOUR_IN_MILLISECONDS + extraMilliseconds);
  const refusedWith = (availableSeconds: number) => ({
    statusCode: 409,
    payload: {
      error: "active_vip_limit_exceeded",
      message: "The activation would exceed the limit of active VIP time.",
      maxActiveVipSeconds: 21 * 24 * 3600,
      availableSeconds,
    },
  });
  vipItemHours = 15 * 24;

  vipExpiresAt = activeDays(6, 1);
  await assert.rejects(activate15Days(), refusedWith(15 * 24 * 3600 - 1));
  vipExpiresAt = activeDays(30); // From before the limit
  await assert.rejects(activate15Days(), refusedWith(0));
  assert.equal(itemQuantity, 5);

  vipExpiresAt = activeDays(6);
  await activate15Days();
  assert.deepEqual([vipExpiresAt, itemQuantity], [activeDays(21), 4]);
});
