import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { itemUsageLogs } from "@/db/schema";
import {
  createPlayer,
  getTransferPassItemId,
  getVipItemId,
  givePlayerItem,
  HOUR_IN_SECONDS,
  readAchievementCodes,
  readPlayer,
  readPlayerItemQuantity,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { startGameplayPresence } from "@/services/gameplayPresenceStore";
import { consumeMultipleVipItems, consumeVipItem } from "@/services/vip";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const HOUR_IN_MILLISECONDS = HOUR_IN_SECONDS * 1000;
const VIP_COOLDOWN_SECONDS = 300;
const SCHEDULE_KEY = "auto_goal:v1:schedule";

let playerId: string;
let vipItemId: string;

useIntegrationServices({ now: NOW });

beforeEach(async () => {
  ({ playerId } = await createPlayer());
  vipItemId = await getVipItemId(HOUR_IN_SECONDS);
});

async function readVipHoursFromNow(): Promise<number> {
  const { vipExpiresAt } = await readPlayer(playerId);
  return (vipExpiresAt.getTime() - NOW.getTime()) / HOUR_IN_MILLISECONDS;
}

test("activating a VIP uses one item and starts now", async () => {
  await givePlayerItem({ playerId, itemId: vipItemId, quantity: 3 });

  const result = await consumeVipItem({ playerId, itemId: vipItemId });

  assert.equal(result.remainingQuantity, 2);
  assert.equal(await readVipHoursFromNow(), 1);
  assert.equal(await readPlayerItemQuantity(playerId, vipItemId), 2);
  assert.deepEqual(await readAchievementCodes(playerId), ["first_vip_activated"]);
  const usageLogs = await db
    .select({ quantityUsed: itemUsageLogs.quantityUsed, reason: itemUsageLogs.reason })
    .from(itemUsageLogs)
    .where(eq(itemUsageLogs.playerId, playerId));
  assert.deepEqual(usageLogs, [{ quantityUsed: 1, reason: "vip_consumed" }]);
});

test("concurrent activations stack the time and never use more items than the player has", async () => {
  await givePlayerItem({ playerId, itemId: vipItemId, quantity: 3 });

  const results = await Promise.allSettled(
    Array.from({ length: 6 }, () => consumeVipItem({ playerId, itemId: vipItemId }))
  );

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 3);
  assert.equal(await readVipHoursFromNow(), 3);
  assert.equal(await readPlayerItemQuantity(playerId, vipItemId), 0);
});

test("activating all adds the time of every item to the active VIP", async () => {
  const dayVipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  await givePlayerItem({ playerId, itemId: vipItemId, quantity: 1 });
  await givePlayerItem({ playerId, itemId: dayVipItemId, quantity: 2 });

  await consumeVipItem({ playerId, itemId: vipItemId });
  await consumeMultipleVipItems({ playerId, itemId: dayVipItemId, quantity: "all" });

  assert.equal(await readVipHoursFromNow(), 1 + 48);
});

test("an activation that fails changes nothing", async () => {
  const transferPassItemId = await getTransferPassItemId();
  await givePlayerItem({ playerId, itemId: vipItemId, quantity: 1 });
  await givePlayerItem({ playerId, itemId: transferPassItemId, quantity: 1 });

  await assert.rejects(
    consumeMultipleVipItems({ playerId, itemId: vipItemId, quantity: 2 }),
    /does not have enough VIP item quantity/
  );
  await assert.rejects(consumeVipItem({ playerId, itemId: transferPassItemId }), /not a VIP item/);

  assert.equal((await readPlayer(playerId)).vipExpiresAt, null);
  assert.equal(await readPlayerItemQuantity(playerId, vipItemId), 1);
  assert.equal(await readPlayerItemQuantity(playerId, transferPassItemId), 1);
});

test("activation caps the running cooldowns and the next auto goal at 5 minutes", async () => {
  await givePlayerItem({ playerId, itemId: vipItemId, quantity: 1 });
  await startGameplayPresence(playerId); // Standard cooldowns: 10 minutes
  await redisClient.expire(`cooldown:v1:free_kick:${playerId}`, 100);
  await redisClient.del(`cooldown:v1:trail:${playerId}`);

  await consumeVipItem({ playerId, itemId: vipItemId });

  const penaltySeconds = await redisClient.ttl(`cooldown:v1:penalty:${playerId}`);
  assert.ok(penaltySeconds > 100 && penaltySeconds <= VIP_COOLDOWN_SECONDS);
  // A shorter cooldown is not extended, and a finished one is not created again
  const freeKickSeconds = await redisClient.ttl(`cooldown:v1:free_kick:${playerId}`);
  assert.ok(freeKickSeconds > 0 && freeKickSeconds <= 100);
  assert.equal(await redisClient.exists(`cooldown:v1:trail:${playerId}`), 0);
  assert.equal(
    await redisClient.zscore(SCHEDULE_KEY, playerId),
    String(NOW.getTime() + VIP_COOLDOWN_SECONDS * 1000)
  );
});

test("activation does not put an offline player in the auto goal schedule", async () => {
  await givePlayerItem({ playerId, itemId: vipItemId, quantity: 1 });

  await consumeVipItem({ playerId, itemId: vipItemId });

  assert.equal(await redisClient.zscore(SCHEDULE_KEY, playerId), null);
  assert.deepEqual(await redisClient.keys("cooldown:v1:*"), []);
});
