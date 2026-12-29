import type { NewsStory } from "@/components/news/news-data";
import type { NewsPost, NewsSummary } from "@/lib/news-api";

import { formatBrasiliaLongDate } from "../../lib/brasiliaTime.ts";
import { getImageUrl } from "../../lib/image-url.ts";

/** All the texts are plain text, except the body of a post, which is markdown. */
export type NewsListItem = {
  /** Only in the mock data: the API has no categories. */
  category?: string;
  coverImageUrl?: string;
  /** The address of the complete post. Missing in the mock data, where the list has the whole text. */
  href?: string;
  id: string;
  publishedDateText: string;
  text: string;
  title: string;
};

export type NewsArticle = {
  body: string;
  coverImageUrl?: string;
  publishedDateText: string;
  title: string;
};

/** The id of the news panel, to open a post, or go back to the list, without the top of the page before it. */
export const NEWS_PANEL_ID = "gazeta";

export function toNewsListItem({ coverImageUrl, id, publishedAt, summary, title }: NewsSummary): NewsListItem {
  return {
    coverImageUrl: getImageUrl(coverImageUrl),
    href: `/noticias/${encodeURIComponent(id)}#${NEWS_PANEL_ID}`,
    id,
    publishedDateText: formatBrasiliaLongDate(new Date(publishedAt)),
    text: summary ?? "",
    title,
  };
}

export function toNewsArticle({ body, coverImageUrl, publishedAt, title }: NewsPost): NewsArticle {
  return {
    body,
    coverImageUrl: getImageUrl(coverImageUrl),
    publishedDateText: formatBrasiliaLongDate(new Date(publishedAt)),
    title,
  };
}

/** From the newest story to the oldest one. */
export function toMockNewsListItems(stories: NewsStory[]): NewsListItem[] {
  return stories
    .toSorted((firstStory, secondStory) => Date.parse(secondStory.publishedAt) - Date.parse(firstStory.publishedAt))
    .map(({ category, highlight, id, publishedAt, summary, title }) => ({
      category,
      id,
      publishedDateText: formatBrasiliaLongDate(new Date(publishedAt)),
      text: `${summary} ${highlight}`,
      title,
    }));
}
