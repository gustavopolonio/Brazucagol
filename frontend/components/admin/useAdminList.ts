"use client";

import { useState } from "react";

import { useServerData } from "@/components/session/useServerData";
import { createGrowingList, type LoadListStart } from "@/lib/growing-list";
import type { ServerList } from "@/lib/server-list";

export type AdminListState<Item> = {
  hasMore: boolean;
  isLoadingMore: boolean;
  /** The list could not be loaded again, so it may miss the last changes or the items that were asked. */
  isOutdated: boolean;
  list: ServerList<Item>;
  /** Loads the list again and keeps the current one on the screen until then. */
  refresh: () => Promise<void>;
  reload: () => void;
  showMore: () => void;
};

/** `loadListStart` is read only once: give another `key` to the component to load another list. */
export function useAdminList<Item>(loadListStart: LoadListStart<Item>, failureMessage: string): AdminListState<Item> {
  const [growingList] = useState(() => createGrowingList(loadListStart));
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const { content, refresh, reload } = useServerData(growingList.load, failureMessage);
  const isReady = content.status === "ready";

  async function showMore() {
    growingList.wantMore();
    setIsLoadingMore(true);
    await refresh();
    setIsLoadingMore(false);
  }

  return {
    hasMore: isReady && content.data.data.hasMore,
    isLoadingMore,
    isOutdated: isReady && content.data.isOutdated,
    list: isReady ? { items: content.data.data.items, status: "ready" } : content,
    refresh,
    reload,
    showMore: () => void showMore(),
  };
}
