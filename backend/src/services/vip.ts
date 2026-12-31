import { MAX_ACTIVE_VIP_SECONDS } from "@/config/vip";
import { db } from "@/lib/drizzle";
import { insertPlayerItemUsageLog } from "@/repositories/itemUsageLogsRepository";
import {
  decrementPlayerItemLot,
  listPlayerItemLotsForUpdate,
} from "@/repositories/playerItemsRepository";
import { getPlayerVipForUpdate, updatePlayerVipExpiresAt } from "@/repositories/playerRepository";
import { getStoreItemById } from "@/repositories/storeItemsRepository";
import { unlockAchievement } from "@/services/achievements";
import { capCooldownsForActiveVip } from "@/services/gameplayPresenceStore";
import { isLotExpired, sumLotQuantities, takeFromLots } from "@/services/itemLots";
import { ActiveVipLimitError } from "@/services/vipError";
import { isVipActive } from "@/utils/gameplay";
import { assertPositiveInteger } from "@/utils/validation";

export const VIP_USAGE_REASON = "vip_consumed";
const SECONDS_TO_MILLISECONDS = 1000;

export interface ConsumeVipItemParams {
  playerId: string;
  itemId: string;
}

export interface ConsumeMultipleVipItemsParams {
  playerId: string;
  itemId: string;
  quantity: number | "all";
}

interface ConsumeVipItemQuantityParams {
  playerId: string;
  itemId: string;
  quantity: number | "all";
}

async function consumeVipItemQuantity({
  playerId,
  itemId,
  quantity,
}: ConsumeVipItemQuantityParams): Promise<ConsumeVipItemResult> {
  const consumeVipItemResult = await db.transaction(async (transaction) => {
    const player = await getPlayerVipForUpdate({
      db: transaction,
      playerId,
    });

    if (!player) {
      throw new Error("Player not found.");
    }

    const storeItem = await getStoreItemById({
      db: transaction,
      storeItemId: itemId,
    });

    if (!storeItem) {
      throw new Error("Store item not found.");
    }

    if (storeItem.type !== "vip") {
      throw new Error("Provided item is not a VIP item.");
    }

    if (storeItem.durationSeconds === null || storeItem.durationSeconds <= 0) {
      throw new Error("VIP item has invalid durationSeconds.");
    }

    const playerVipLots = await listPlayerItemLotsForUpdate({
      db: transaction,
      playerId,
      itemId,
    });
    // After the locks: a lot can expire, and the active VIP end, while waiting for them.
    const currentDate = new Date();
    const usableVipLots = playerVipLots.filter((lot) => !isLotExpired(lot, currentDate));
    const usableQuantity = sumLotQuantities(usableVipLots);
    const quantityToConsume = quantity === "all" ? usableQuantity : quantity;
    const consumedLots = takeFromLots({ lots: usableVipLots, quantity: quantityToConsume });

    if (quantityToConsume < 1 || !consumedLots) {
      throw new Error("Player does not have enough VIP item quantity.");
    }

    const totalDurationSeconds = storeItem.durationSeconds * quantityToConsume;
    assertPositiveInteger(totalDurationSeconds, "totalDurationSeconds");

    const vipDurationStartAt = isVipActive(player.vipExpiresAt, currentDate)
      ? player.vipExpiresAt
      : currentDate;
    const newVipExpiresAt = new Date(
      vipDurationStartAt.getTime() + totalDurationSeconds * SECONDS_TO_MILLISECONDS
    );

    const maxVipExpiresAt =
      currentDate.getTime() + MAX_ACTIVE_VIP_SECONDS * SECONDS_TO_MILLISECONDS;

    if (newVipExpiresAt.getTime() > maxVipExpiresAt) {
      const availableMilliseconds = maxVipExpiresAt - vipDurationStartAt.getTime();
      throw new ActiveVipLimitError(
        Math.max(0, Math.floor(availableMilliseconds / SECONDS_TO_MILLISECONDS))
      );
    }

    for (const { lot, quantity: quantityToDecrease } of consumedLots) {
      const consumedLot = await decrementPlayerItemLot({
        db: transaction,
        lotId: lot.id,
        quantityToDecrease,
      });

      if (!consumedLot) {
        throw new Error("Unable to consume VIP item.");
      }
    }

    const updatedPlayerVip = await updatePlayerVipExpiresAt({
      db: transaction,
      playerId,
      vipExpiresAt: newVipExpiresAt,
    });

    if (!updatedPlayerVip) {
      throw new Error("Unable to extend player VIP.");
    }

    await insertPlayerItemUsageLog({
      db: transaction,
      itemId,
      playerId,
      quantityUsed: quantityToConsume,
      reason: VIP_USAGE_REASON,
    });

    console.log(
      `[vip] playerId=${playerId} itemId=${itemId} quantity=${quantityToConsume} newVipExpiresAt=${newVipExpiresAt.toISOString()}`
    );

    return {
      playerId,
      itemId,
      quantityConsumed: quantityToConsume,
      remainingQuantity: usableQuantity - quantityToConsume,
      newVipExpiresAt,
    };
  });

  // After the commit, so a Redis failure cannot undo the activation. Not awaited (it never throws),
  // so the activation does not hang on the Redis client retries while Redis is down.
  void capCooldownsForActiveVip(playerId);

  await unlockAchievement(playerId, "first_vip_activated");

  return consumeVipItemResult;
}

export interface ConsumeVipItemResult {
  playerId: string;
  itemId: string;
  quantityConsumed: number;
  remainingQuantity: number;
  newVipExpiresAt: Date;
}

export async function consumeVipItem({
  playerId,
  itemId,
}: ConsumeVipItemParams): Promise<ConsumeVipItemResult> {
  return consumeVipItemQuantity({
    playerId,
    itemId,
    quantity: 1,
  });
}

export async function consumeMultipleVipItems({
  playerId,
  itemId,
  quantity,
}: ConsumeMultipleVipItemsParams): Promise<ConsumeVipItemResult> {
  if (quantity !== "all") {
    assertPositiveInteger(quantity, "quantity");
  }

  return consumeVipItemQuantity({
    playerId,
    itemId,
    quantity,
  });
}
