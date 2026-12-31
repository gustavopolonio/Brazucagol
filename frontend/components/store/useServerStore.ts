"use client";

import { useEffect, useState } from "react";

import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { buyStoreItem } from "@/components/store/buy-store-item";
import { usePaymentOrder } from "@/components/store/usePaymentOrder";
import { getGameSocketClient } from "@/lib/game-socket";
import { keepLastData } from "@/lib/keep-last-data";
import { startScreenRefresh } from "@/lib/screen-refresh";
import { isSessionRefusal } from "@/lib/session-refusal";
import {
  storeApi,
  type CoinStoreItem,
  type PlayerPurchase,
  type RealMoneyStoreItem,
  type StoreCatalogItem,
} from "@/lib/store-api";

export type StoreData = {
  coins: number;
  items: StoreCatalogItem[];
  /** `null` when only the history could not be loaded: the player can still buy. */
  purchases: PlayerPurchase[] | null;
};

async function loadPurchases(signal: AbortSignal): Promise<PlayerPurchase[] | null> {
  try {
    return await storeApi.getPurchases(signal);
  } catch (error) {
    if (isSessionRefusal(error)) {
      throw error;
    }

    return null;
  }
}

/** All in one request to the screen, so a session that ended is only reported once. */
async function loadStoreData(signal: AbortSignal): Promise<StoreData> {
  const [coins, items, purchases] = await Promise.all([
    storeApi.getCoins(signal),
    storeApi.getItems(signal),
    loadPurchases(signal),
  ]);

  return { coins, items, purchases };
}

export function useServerStore() {
  const [loadStore] = useState(() => keepLastData(loadStoreData));
  const { content, refresh, reload } = useServerData(loadStore, "Não foi possível carregar a loja.");
  const { feedback, run, runningActionId } = useServerAction(refresh);
  // The purchase is in the history as soon as it is paid.
  const { buy, cancel, check, close, hasReturned, state } = usePaymentOrder(() => void refresh());

  // A goal gives coins.
  useEffect(
    () =>
      startScreenRefresh({
        listen: (socketClient, onChange) =>
          socketClient.on("goal_result", ({ status }) => {
            if (status === "scored") {
              onChange();
            }
          }),
        refresh: () => void refresh(),
        socketClient: getGameSocketClient(),
      }),
    [refresh],
  );

  return {
    buyItem: (item: CoinStoreItem, quantity: number) => run(item.id, () => buyStoreItem(item, quantity)),
    buyItemWithRealMoney: (item: RealMoneyStoreItem, quantity: number) => run(item.id, () => buy(item, quantity)),
    /** Nothing else can be bought until the server answered and the store was loaded again. */
    buyingItemId: runningActionId,
    content,
    feedback,
    paymentOrder: {
      hasReturned,
      onCancel: (paymentOrderId: string) => run(paymentOrderId, () => cancel(paymentOrderId)),
      onCheck: check,
      onClose: close,
      state,
    },
    /** Loads the store again and keeps the current one on the screen until then. */
    refresh: () => void refresh(),
    reload,
  };
}
