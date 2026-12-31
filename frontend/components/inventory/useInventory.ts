"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

import { mockInventoryApi, useMockActiveVip, type InventoryItem } from "@/components/inventory/inventory-data";
import {
  getInventoryLoadFailure,
  getVipUsedFeedback,
  getVipUseErrorFeedback,
  toInventoryItems,
  type InventoryFeedback,
  type InventoryLoadFailure,
} from "@/components/inventory/inventory-view";
import type { ActiveVipState } from "@/components/layout/player-summary-view";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { inventoryApi, type ItemInventory } from "@/lib/inventory-api";
import { keepLastItems } from "@/lib/items-refresh";
import type { KeptData } from "@/lib/keep-last-data";
import { getPlayerProfileClient } from "@/lib/player-profile";
import { SERVER_URL } from "@/lib/server-url";
import { usePlayerProfileStore } from "@/stores/playerProfileStore";

const currentInventoryApi = SERVER_URL ? inventoryApi : mockInventoryApi;

type InventoryContent =
  | { failure: InventoryLoadFailure; status: "failed" }
  | {
    expiredItems: InventoryItem[];
    /** The items could not be loaded again, so one that expired or was used can still be on the screen. */
    isOutdated: boolean;
    items: InventoryItem[];
    status: "ready";
  }
  | { status: "loading" };

type Inventory = {
  consumeVip: (itemId: string, quantity: number) => void;
  content: InventoryContent;
  feedback: InventoryFeedback | null;
  /** Nothing else can be used until the server answered and the items were loaded again. */
  itemIdInUse: string | null;
  /** Loads the items again and keeps the current ones on the screen, after a failure too. */
  refresh: () => void;
  /** Loads the items again from the "loading" state, for the button that tries again after the first failure. */
  reload: () => void;
};

async function fetchContent(
  loadKeptItems: (signal: AbortSignal) => Promise<KeptData<ItemInventory>>,
  signal: AbortSignal,
): Promise<InventoryContent> {
  try {
    const {
      data: { expiredItems, items },
      isOutdated,
    } = await loadKeptItems(signal);

    return {
      expiredItems: toInventoryItems(expiredItems),
      isOutdated,
      items: toInventoryItems(items),
      status: "ready",
    };
  } catch (error) {
    return { failure: getInventoryLoadFailure(error), status: "failed" };
  }
}

export function useInventory(): Inventory {
  const { reloadSession } = usePlayerSession();
  const [loadKeptItems] = useState(() => keepLastItems((signal) => currentInventoryApi.getPlayerItems(signal)));
  const [content, setContent] = useState<InventoryContent>({ status: "loading" });
  const [feedback, setFeedback] = useState<InventoryFeedback | null>(null);
  const [itemIdInUse, setItemIdInUse] = useState<string | null>(null);
  const loadAbortControllerRef = useRef<AbortController | null>(null);
  // The state changes only in the next render, too late for the second click of a double click.
  const isUsingItemRef = useRef(false);

  const loadItems = useCallback((): Promise<void> => {
    loadAbortControllerRef.current?.abort();
    const abortController = new AbortController();
    loadAbortControllerRef.current = abortController;

    return fetchContent(loadKeptItems, abortController.signal).then((loadedContent) => {
      if (!abortController.signal.aborted) {
        setContent(loadedContent);
      }
    });
  }, [loadKeptItems]);

  useEffect(() => {
    void loadItems();

    return () => loadAbortControllerRef.current?.abort();
  }, [loadItems]);

  const isSessionExpired = content.status === "failed" && content.failure.reason === "sessionExpired";
  // `SessionGuard` asks for the login when the session is loaded again.
  const handleExpiredSession = useEffectEvent(reloadSession);

  useEffect(() => {
    if (isSessionExpired) {
      handleExpiredSession();
    }
  }, [isSessionExpired]);

  async function consumeVipAndReload(itemId: string, quantity: number) {
    if (isUsingItemRef.current) {
      return;
    }

    isUsingItemRef.current = true;
    setItemIdInUse(itemId);
    setFeedback(null);

    setFeedback(await currentInventoryApi.consumeVip(itemId, quantity).then(getVipUsedFeedback, getVipUseErrorFeedback));
    // After an error too: the VIP may have been used, or the items on the screen may be old.
    await loadItems();
    // "Minha conta" shows when the VIP ends.
    getPlayerProfileClient()?.refresh();

    isUsingItemRef.current = false;
    setItemIdInUse(null);
  }

  return {
    consumeVip: (itemId, quantity) => void consumeVipAndReload(itemId, quantity),
    content,
    feedback,
    itemIdInUse,
    refresh: () => {
      // After a VIP is used the items are loaded anyway, and nothing can interrupt it.
      if (!isUsingItemRef.current) {
        void loadItems();
      }
    },
    reload: () => {
      setContent({ status: "loading" });
      void loadItems();
    },
  };
}

/** The VIP that is active now, loaded again after one is used. */
export const useActiveVip: () => ActiveVipState = SERVER_URL ? () => usePlayerProfileStore() : useMockActiveVip;
