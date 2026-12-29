import { db } from "@/lib/drizzle";
import {
  createNewsPost,
  updateNewsPost,
  type AdminNewsPostRow,
  type NewsPostValues,
} from "@/repositories/newsRepository";
import { announcePublishedNewsPosts } from "@/services/newsPublication";
import { type NewsCursor } from "@/types/news.types";

// Not awaited: a slow or failing Redis must not delay or fail the admin request.
function announcePublishedNewsPostsInBackground(): void {
  announcePublishedNewsPosts().catch((error) => {
    console.error("[news] failed to announce published posts", error);
  });
}

interface CreateNewsProps {
  authorUserId: string;
  values: NewsPostValues;
}

export async function createNews({
  authorUserId,
  values,
}: CreateNewsProps): Promise<AdminNewsPostRow> {
  const newsPost = await createNewsPost({ db, authorUserId, values });

  announcePublishedNewsPostsInBackground();

  return newsPost;
}

interface UpdateNewsProps {
  newsId: string;
  values: Partial<NewsPostValues>;
}

export async function updateNews({
  newsId,
  values,
}: UpdateNewsProps): Promise<AdminNewsPostRow | null> {
  const { publishedAt } = values;
  // The post goes back to draft or scheduled, so it is announced again when it is published again.
  const isUnpublished =
    publishedAt === null || (publishedAt !== undefined && publishedAt.getTime() > Date.now());

  const newsPost = await updateNewsPost({
    db,
    newsId,
    values,
    shouldResetPublishedEvent: isUnpublished,
  });

  if (newsPost) {
    announcePublishedNewsPostsInBackground();
  }

  return newsPost;
}

interface BuildNewsPageProps<Post> {
  // Up to `limit + 1` posts: the extra one only tells that there is a next page.
  posts: Post[];
  limit: number;
  getCursor: (post: Post) => NewsCursor;
}

// `nextBefore` is the `before` of the next (older) page, or null in the last page.
export function buildNewsPage<Post>({ posts, limit, getCursor }: BuildNewsPageProps<Post>) {
  const pagePosts = posts.slice(0, limit);

  if (posts.length <= limit) {
    return { news: pagePosts, nextBefore: null };
  }

  const { date, id } = getCursor(pagePosts[pagePosts.length - 1]);

  return { news: pagePosts, nextBefore: `${date.toISOString()}_${id}` };
}
