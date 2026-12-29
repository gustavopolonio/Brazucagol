import { apiClient, ApiError, type createApiClient } from "./api-client.ts";
import { isDateText, readList, type Unverified } from "./game-data-api.ts";
import { keepLastData } from "./keep-last-data.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

/** The most posts that `GET /news` returns at once. */
const MAX_NEWS_PER_REQUEST = 50;

const NEWS_PER_PAGE = 10;

/** One post of `GET /news`. The texts are plain text written by an admin: never render them as HTML. */
export type NewsSummary = {
  coverImageUrl: string | null;
  id: string;
  publishedAt: string;
  summary: string | null;
  title: string;
};

/** The post of `GET /news/:newsId`. The body is markdown: see `components/news/news-markdown.ts`. */
export type NewsPost = NewsSummary & {
  body: string;
};

export type LatestNews<News = NewsSummary> = {
  hasMore: boolean;
  news: News[];
};

type NewsResponse = {
  news: unknown[];
  /** The `before` of the next page, or `null` in the last one. */
  nextBefore: string | null;
};

/** The first `count` posts of an endpoint with the pages of `GET /news`. */
export async function getFirstNews<News>(
  client: ApiClient,
  path: `/${string}`,
  isNews: (value: unknown) => value is News,
  count: number,
  signal?: AbortSignal,
): Promise<LatestNews<News>> {
  const news: News[] = [];
  let before: string | null = null;

  for (let missingCount = count; missingCount > 0; missingCount -= MAX_NEWS_PER_REQUEST) {
    const response: Unverified<NewsResponse> = await client.get(path, {
      query: { before, limit: Math.min(missingCount, MAX_NEWS_PER_REQUEST) },
      signal,
    });

    news.push(...readList(response?.news, isNews));
    before = typeof response?.nextBefore === "string" ? response.nextBefore : null;

    if (before === null) {
      break;
    }
  }

  return { hasMore: before !== null, news };
}

function isNewsSummary(value: unknown): value is NewsSummary {
  const news = value as Unverified<NewsSummary>;

  return (
    typeof news?.id === "string" &&
    typeof news.title === "string" &&
    (news.summary === null || typeof news.summary === "string") &&
    (news.coverImageUrl === null || typeof news.coverImageUrl === "string") &&
    isDateText(news.publishedAt)
  );
}

function isNewsPost(value: unknown): value is NewsPost {
  return isNewsSummary(value) && typeof (value as Unverified<NewsPost>)?.body === "string";
}

/** These endpoints do not ask for a session. */
export function createNewsApi(client: ApiClient) {
  return {
    /** The `count` latest posts, from the newest one to the oldest one. */
    getLatestNews(count: number, signal?: AbortSignal): Promise<LatestNews> {
      return getFirstNews(client, "/news", isNewsSummary, count, signal);
    },

    /** `null` when it does not exist, or is not published. */
    async getNewsPost(newsId: string, signal?: AbortSignal): Promise<NewsPost | null> {
      let newsPost: unknown;

      try {
        newsPost = await client.get<unknown>(`/news/${encodeURIComponent(newsId)}`, { signal });
      } catch (error) {
        // 400: the id in the address of the screen is not the id of a post.
        if (error instanceof ApiError && (error.status === 400 || error.status === 404)) {
          return null;
        }

        throw error;
      }

      if (!isNewsPost(newsPost)) {
        throw new Error("The API answered with a post that cannot be read");
      }

      return newsPost;
    },
  };
}

export const newsApi = createNewsApi(apiClient);

/**
 * The posts of the list on the screen. They are always loaded from the newest one, because a post can be published,
 * removed or change its date while the list is open.
 */
export function createNewsFeed<News>({
  getLatestNews,
}: {
  getLatestNews: (count: number, signal?: AbortSignal) => Promise<LatestNews<News>>;
}) {
  let wantedCount = NEWS_PER_PAGE;

  return {
    load: keepLastData((signal) => getLatestNews(wantedCount, signal)),
    /** The next `load` has one more page. */
    wantMore(): void {
      wantedCount += NEWS_PER_PAGE;
    },
  };
}
