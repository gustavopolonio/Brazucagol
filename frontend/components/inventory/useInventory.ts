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
import { inventoryApi } from "@/lib/inventory-api";
import { getPlayerProfileClient } from "@/lib/player-profile";
import { SERVER_URL } from "@/lib/server-url";
import { usePlayerProfileStore } from "@/stores/playerProfileStore";

const currentInventoryApi = SERVER_URL ? inventoryApi : mockInventoryApi;

type InventoryContent =
  | { failure: InventoryLoadFailure; status: "failed" }
  | {
    expiredItems: InventoryItem[];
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
  /** Loads the items again and keeps the current ones on the screen until then. */
  refresh: () => void;
  reload: () => void;
};

async function fetchContent(signal: AbortSignal): Promise<InventoryContent> {
  try {
    const { expiredItems, items } = await currentInventoryApi.getPlayerItems(signal);

    return {
      expiredItems: toInventoryItems(expiredItems),
      items: toInventoryItems(items),
      status: "ready",
    };
  } catch (error) {
    return { failure: getInventoryLoadFailure(error), status: "failed" };
  }
}

export function useInventory(): Inventory {
  const { reloadSession } = usePlayerSession();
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

    return fetchContent(abortController.signal).then((loadedContent) => {
      if (!abortController.signal.aborted) {
        setContent(loadedContent);
      }
    });
  }, []);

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
    refresh: () => void loadItems(),
    reload: () => {
      setContent({ status: "loading" });
      void loadItems();
    },
  };
}

/** The VIP that is active now, loaded again after one is used. */
export const useActiveVip: () => ActiveVipState = SERVER_URL ? () => usePlayerProfileStore() : useMockActiveVip;
