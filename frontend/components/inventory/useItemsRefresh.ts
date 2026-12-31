"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";

import { useServerData } from "@/components/session/useServerData";
import type { PlayerItem } from "@/lib/inventory-api";
import { hasExpiringLot, keepLastItems, startItemsRefresh } from "@/lib/items-refresh";
import type { ServerData } from "@/lib/server-list";

export type RefreshedItems<Data> = {
  content: ServerData<Data>;
  /** The items could not be loaded again, so one that expired or was used can still be on the screen. */
  isOutdated: boolean;
  /** Loads again and keeps the current items on the screen, after a failure too. */
  refresh: () => Promise<void>;
  /** Loads again from the "loading" state, for the button that tries again after the first failure. */
  reload: () => void;
};

/** `useServerData` for items. `loadItems` must not change between renders. */
export function useRefreshedItems<Data>(
  loadItems: (signal: AbortSignal) => Promise<Data>,
  failureMessage: string,
): RefreshedItems<Data> {
  const loadKeptItems = useMemo(() => keepLastItems(loadItems), [loadItems]);
  const { content, refresh, reload } = useServerData(loadKeptItems, failureMessage);
  const isReady = content.status === "ready";

  return {
    content: isReady ? { data: content.data.data, status: "ready" } : content,
    isOutdated: isReady && content.data.isOutdated,
    refresh,
    reload,
  };
}

/**
 * Loads the items again once a minute while one of them can expire, so an expired one is not offered for long. `items`
 * are the ones that can be used, or none until they are loaded. Returns the current date, for the time left of each item.
 */
export function useItemsRefresh(items: Pick<PlayerItem, "lots">[], refreshItems: () => void): Date {
  const [currentDate, setCurrentDate] = useState(() => new Date());

  const handleRefresh = useEffectEvent(() => {
    setCurrentDate(new Date());

    if (hasExpiringLot(items)) {
      refreshItems();
    }
  });

  useEffect(() => startItemsRefresh(() => handleRefresh()), []);

  return currentDate;
}
