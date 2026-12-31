import { getGameplayClient } from "@/lib/gameplay";
import { getPlayerProfileClient } from "@/lib/player-profile";
import { isSessionRefusal } from "@/lib/session-refusal";
import { storeApi, type CoinStoreItem } from "@/lib/store-api";
import { getPurchasedFeedback, getPurchaseErrorFeedback } from "@/lib/store-messages";
import type { ActionFeedback } from "@/lib/transfer-messages";

/** Pays with the coins of the player. The header and the profile are loaded again, and the caller loads its screen. */
export async function buyStoreItem({ id, name }: CoinStoreItem, quantity: number): Promise<ActionFeedback> {
  try {
    await storeApi.buyItem(id, quantity);
    refreshPlayer();

    return getPurchasedFeedback(name, quantity);
  } catch (error) {
    // Without a session these requests would only be refused too, and the caller already reports it.
    if (!isSessionRefusal(error)) {
      // The item may have been bought, or the coins on the screen may be old.
      refreshPlayer();
    }

    return getPurchaseErrorFeedback(error);
  }
}

function refreshPlayer(): void {
  getGameplayClient()?.refreshCoins();
  getPlayerProfileClient()?.refresh();
}
