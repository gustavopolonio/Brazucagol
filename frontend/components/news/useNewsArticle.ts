"use client";

import { useCallback } from "react";

import { newsStories } from "@/components/news/news-data";
import { toMockNewsListItems, toNewsArticle, type NewsArticle } from "@/components/news/news-view";
import { useServerList } from "@/components/session/useServerList";
import { newsApi } from "@/lib/news-api";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type NewsArticleContent = {
  /** A list with only the post, or empty when it does not exist. */
  list: ServerList<NewsArticle>;
  reload: () => void;
};

function useServerNewsArticle(newsId: string): NewsArticleContent {
  const loadArticle = useCallback(
    async (signal: AbortSignal): Promise<NewsArticle[]> => {
      const newsPost = await newsApi.getNewsPost(newsId, signal);

      return newsPost ? [toNewsArticle(newsPost)] : [];
    },
    [newsId],
  );

  return useServerList(loadArticle, "Não foi possível carregar a notícia.");
}

function useMockNewsArticle(newsId: string): NewsArticleContent {
  const items = toMockNewsListItems(newsStories)
    .filter(({ id }) => id === newsId)
    .map(({ publishedDateText, text, title }) => ({ body: text, publishedDateText, title }));

  return { list: { items, status: "ready" }, reload: () => {} };
}

export const useNewsArticle = SERVER_URL ? useServerNewsArticle : useMockNewsArticle;
