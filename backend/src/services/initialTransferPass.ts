import { INITIAL_TRANSFER_PASS_QUANTITY } from "@/config/transfers";
import { Transaction } from "@/lib/drizzle";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import { getStoreItemByTypeAndDurationSeconds } from "@/repositories/storeItemsRepository";

interface GrantInitialTransferPassParams {
  transaction: Transaction;
  playerId: string;
}

export interface FreeTransferPass {
  isGranted: boolean;
  /** `null` when the pass was not granted. */
  itemId: string | null;
}

/**
 * Must run in the transaction that creates the player: the unique user of a player is what
 * guarantees that a retry never grants a second pass.
 *
 * Not granted when the store has no transfer pass item, so the player is created without it.
 */
export async function grantInitialTransferPass({
  transaction,
  playerId,
}: GrantInitialTransferPassParams): Promise<FreeTransferPass> {
  const transferPassItem = await getStoreItemByTypeAndDurationSeconds({
    db: transaction,
    itemType: "transfer_pass",
    durationSeconds: null,
  });

  if (!transferPassItem) {
    return { isGranted: false, itemId: null };
  }

  await upsertPlayerItemQuantityIncrease({
    db: transaction,
    playerId,
    itemId: transferPassItem.id,
    quantityToIncrease: INITIAL_TRANSFER_PASS_QUANTITY,
  });

  return { isGranted: true, itemId: transferPassItem.id };
}
