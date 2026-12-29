import { Transaction } from "@/lib/drizzle";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import { getStoreItemByTypeAndDurationSeconds } from "@/repositories/storeItemsRepository";

const INITIAL_TRANSFER_PASS_QUANTITY = 1;

interface GrantInitialTransferPassParams {
  transaction: Transaction;
  playerId: string;
}

/**
 * Must run in the transaction that creates the player: the unique user of a player is what
 * guarantees that a retry never grants a second pass.
 *
 * Returns false when the store has no transfer pass item, so the player is created without it.
 */
export async function grantInitialTransferPass({
  transaction,
  playerId,
}: GrantInitialTransferPassParams): Promise<boolean> {
  const transferPassItem = await getStoreItemByTypeAndDurationSeconds({
    db: transaction,
    itemType: "transfer_pass",
    durationSeconds: null,
  });

  if (!transferPassItem) {
    return false;
  }

  await upsertPlayerItemQuantityIncrease({
    db: transaction,
    playerId,
    itemId: transferPassItem.id,
    quantityToIncrease: INITIAL_TRANSFER_PASS_QUANTITY,
  });

  return true;
}
