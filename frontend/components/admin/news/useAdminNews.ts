"use client";

import { useState } from "react";

import { mockAdminNews } from "@/components/admin/news/admin-news-data";
import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { getAdminErrorFeedback } from "@/lib/admin-messages";
import { adminNewsApi, type AdminNewsPost, type NewsPostValues } from "@/lib/admin-news-api";
import { createNewsFeed } from "@/lib/news-api";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import type { ActionFeedback } from "@/lib/transfer-messages";

/** Creates a post with all of the values, or changes only these ones of a post that exists. */
export type SaveNewsRequest =
  | { newsId: null; values: NewsPostValues }
  | { newsId: string; values: Partial<NewsPostValues> };

type SaveNewsOptions = {
  /** Called when the server confirmed. */
  onSaved: () => void;
  request: SaveNewsRequest;
  successText: string;
};

type AdminNews = {
  deleteNews: (newsPost: AdminNewsPost) => void;
  feedback: ActionFeedback | null;
  hasMore: boolean;
  /** Nothing else can be sent until the server answered and the list was loaded again. */
  isBusy: boolean;
  isLoadingMore: boolean;
  /** The list could not be loaded again, so it may miss the last changes or the posts that were asked. */
  isOutdated: boolean;
  list: ServerList<AdminNewsPost>;
  /** When the list was loaded: a post that was published just before is not in the future for it. */
  loadedTimestamp: number;
  /** Loads the list again and keeps the current one on the screen until then. */
  refresh: () => void;
  reload: () => void;
  saveNews: (options: SaveNewsOptions) => void;
  showMore: () => void;
};

function createAdminNewsFeed() {
  const newsFeed = createNewsFeed(adminNewsApi);

  return {
    load: async (signal: AbortSignal) => ({ ...(await newsFeed.load(signal)), loadedTimestamp: Date.now() }),
    wantMore: newsFeed.wantMore,
  };
}

function useServerAdminNews(): AdminNews {
  const [newsFeed] = useState(createAdminNewsFeed);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const { content, refresh, reload } = useServerData(newsFeed.load, "Não foi possível carregar as notícias.");
  const { feedback, run, runningActionId } = useServerAction(refresh);
  const isReady = content.status === "ready";

  async function showMore() {
    newsFeed.wantMore();
    setIsLoadingMore(true);
    await refresh();
    setIsLoadingMore(false);
  }

  return {
    deleteNews: ({ id, title }) =>
      run(id, () =>
        adminNewsApi.deleteNewsPost(id).then(
          () => ({ text: `Notícia "${title}" apagada.`, tone: "success" }),
          (error: unknown) => getAdminErrorFeedback("deleteNews", error),
        ),
      ),
    feedback,
    hasMore: isReady && content.data.data.hasMore,
    isBusy: runningActionId !== null,
    isLoadingMore,
    isOutdated: isReady && content.data.isOutdated,
    list: isReady ? { items: content.data.data.news, status: "ready" } : content,
    loadedTimestamp: isReady ? content.data.loadedTimestamp : 0,
    refresh: () => void refresh(),
    reload,
    saveNews: ({ onSaved, request: { newsId, values }, successText }) =>
      run("save-news", () =>
        (newsId === null ? adminNewsApi.createNewsPost(values) : adminNewsApi.updateNewsPost(newsId, values)).then(
          () => {
            onSaved();
            return { text: successText, tone: "success" };
          },
          (error: unknown) => getAdminErrorFeedback("saveNews", error),
        ),
      ),
    showMore: () => void showMore(),
  };
}

const MOCK_ADMIN_NEWS: AdminNews = {
  deleteNews: () => {},
  feedback: null,
  hasMore: false,
  isBusy: false,
  isLoadingMore: false,
  isOutdated: false,
  list: { items: mockAdminNews, status: "ready" },
  loadedTimestamp: 0,
  refresh: () => {},
  reload: () => {},
  saveNews: ({ onSaved }) => onSaved(),
  showMore: () => {},
};

export const useAdminNews: () => AdminNews = SERVER_URL ? useServerAdminNews : () => MOCK_ADMIN_NEWS;
