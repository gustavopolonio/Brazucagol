import { apiClient, type createApiClient } from "./api-client.ts";
import { isDateText, type Unverified } from "./game-data-api.ts";
import { getFirstNews, type LatestNews } from "./news-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "delete" | "get" | "patch" | "post">;

/** What an admin writes in a post. The texts are plain text, and the body is markdown. */
export type NewsPostValues = {
  body: string;
  coverImageUrl: string | null;
  /** `null` for a draft. A post with a date in the future is published at that time. */
  publishedAt: string | null;
  summary: string | null;
  title: string;
};

/** One post of `GET /admin/news`, which has the drafts and the scheduled ones too. */
export type AdminNewsPost = NewsPostValues & {
  id: string;
};

function isAdminNewsPost(value: unknown): value is AdminNewsPost {
  const newsPost = value as Unverified<AdminNewsPost>;

  return (
    typeof newsPost?.id === "string" &&
    typeof newsPost.title === "string" &&
    typeof newsPost.body === "string" &&
    (newsPost.summary === null || typeof newsPost.summary === "string") &&
    (newsPost.coverImageUrl === null || typeof newsPost.coverImageUrl === "string") &&
    (newsPost.publishedAt === null || isDateText(newsPost.publishedAt))
  );
}

/** Only for an admin: the API answers 403 to anyone else. */
export function createAdminNewsApi(client: ApiClient) {
  return {
    /** The `count` posts that were created last, from the newest one to the oldest one. */
    getLatestNews(count: number, signal?: AbortSignal): Promise<LatestNews<AdminNewsPost>> {
      return getFirstNews(client, "/admin/news", isAdminNewsPost, count, signal);
    },

    async createNewsPost(values: NewsPostValues): Promise<void> {
      await client.post("/admin/news", { body: values });
    },

    /** The fields that are not in `values` stay as they are. */
    async updateNewsPost(newsId: string, values: Partial<NewsPostValues>): Promise<void> {
      await client.patch(`/admin/news/${encodeURIComponent(newsId)}`, { body: values });
    },

    async deleteNewsPost(newsId: string): Promise<void> {
      await client.delete(`/admin/news/${encodeURIComponent(newsId)}`);
    },
  };
}

export const adminNewsApi = createAdminNewsApi(apiClient);
