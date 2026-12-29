"use client";

import { useEffect, useState } from "react";

import { newsStories } from "@/components/news/news-data";
import { toMockNewsListItems, toNewsListItem, type NewsListItem } from "@/components/news/news-view";
import { useServerData } from "@/components/session/useServerData";
import { getGameSocketClient } from "@/lib/game-socket";
import { createNewsFeed, newsApi } from "@/lib/news-api";
import { startScreenRefresh } from "@/lib/screen-refresh";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type News = {
  hasMore: boolean;
  isLoadingMore: boolean;
  /** The list could not be loaded again, so it may miss the latest news or the ones that were asked. */
  isOutdated: boolean;
  list: ServerList<NewsListItem>;
  /** Loads the list again and keeps the current one on the screen until then. */
  refresh: () => void;
  reload: () => void;
  showMore: () => void;
};

function useServerNews(): News {
  const [newsFeed] = useState(() => createNewsFeed(newsApi));
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const { content, refresh, reload } = useServerData(newsFeed.load, "Não foi possível carregar as notícias.");
  const isReady = content.status === "ready";

  useEffect(
    () =>
      startScreenRefresh({
        listen: (socketClient, onChange) => socketClient.on("news:published", onChange),
        refresh: () => void refresh(),
        socketClient: getGameSocketClient(),
      }),
    [refresh],
  );

  async function showMore() {
    newsFeed.wantMore();
    setIsLoadingMore(true);
    await refresh();
    setIsLoadingMore(false);
  }

  return {
    hasMore: isReady && content.data.data.hasMore,
    isLoadingMore,
    isOutdated: isReady && content.data.isOutdated,
    list: isReady ? { items: content.data.data.news.map(toNewsListItem), status: "ready" } : content,
    refresh: () => void refresh(),
    reload,
    showMore: () => void showMore(),
  };
}

const MOCK_NEWS: News = {
  hasMore: false,
  isLoadingMore: false,
  isOutdated: false,
  list: { items: toMockNewsListItems(newsStories), status: "ready" },
  refresh: () => {},
  reload: () => {},
  showMore: () => {},
};

export const useNews: () => News = SERVER_URL ? useServerNews : () => MOCK_NEWS;
