import { type Transaction } from "@/lib/drizzle";
import { NEVER_EXPIRES } from "@/repositories/itemLots";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import {
  createPlayerNotification,
  type PlayerNotificationRow,
} from "@/repositories/playerNotificationsRepository";
import { toItemLot } from "@/services/itemLots";

interface GivePermanentVipRewardParams {
  transaction: Transaction;
  playerId: string;
  vipItemId: string;
  vipDurationSeconds: number;
  quantity: number;
  /** Tells the clients what the reward is for. */
  reason: string;
}

/**
 * Gives VIPs that never expire, with their notification. It does not check if the reward was already given:
 * the caller does, in the same transaction, and publishes the returned notification after the commit.
 */
export async function givePermanentVipReward({
  transaction,
  playerId,
  vipItemId,
  vipDurationSeconds,
  quantity,
  reason,
}: GivePermanentVipRewardParams): Promise<PlayerNotificationRow> {
  await upsertPlayerItemQuantityIncrease({
    db: transaction,
    playerId,
    itemId: vipItemId,
    quantityToIncrease: quantity,
    expiry: NEVER_EXPIRES,
  });

  return createPlayerNotification({
    db: transaction,
    playerId,
    type: "vip_received",
    payload: {
      itemId: vipItemId,
      quantity,
      lots: [toItemLot({ ...NEVER_EXPIRES, quantity })],
      vipDurationSeconds,
      reason,
    },
  });
}
