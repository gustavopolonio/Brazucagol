import { and, desc, eq, isNull, lte, sql, type SQL } from "drizzle-orm";
import { type AnyPgColumn } from "drizzle-orm/pg-core";
import { newsPosts, type NewNewsPost, type NewsPost } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { type NewsCursor } from "@/types/news.types";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

const newsPostSummaryColumns = {
  id: newsPosts.id,
  title: newsPosts.title,
  summary: newsPosts.summary,
  coverImageUrl: newsPosts.coverImageUrl,
  publishedAt: newsPosts.publishedAt,
};

const publicNewsPostColumns = {
  ...newsPostSummaryColumns,
  body: newsPosts.body,
  updatedAt: newsPosts.updatedAt,
};

const adminNewsPostColumns = {
  ...publicNewsPostColumns,
  authorUserId: newsPosts.authorUserId,
  createdAt: newsPosts.createdAt,
};

export type NewsPostSummaryRow = Pick<NewsPost, keyof typeof newsPostSummaryColumns>;
export type PublicNewsPostRow = Pick<NewsPost, keyof typeof publicNewsPostColumns>;
export type AdminNewsPostRow = Pick<NewsPost, keyof typeof adminNewsPostColumns>;
export type NewsPostToAnnounceRow = Pick<NewsPost, "id" | "title" | "summary" | "publishedAt">;

export type NewsPostValues = Pick<
  NewNewsPost,
  "title" | "summary" | "body" | "coverImageUrl" | "publishedAt"
>;

function isPublishedCondition(currentDate: Date): SQL | undefined {
  return and(isNull(newsPosts.deletedAt), lte(newsPosts.publishedAt, currentDate));
}

function isBeforeCursorCondition(
  dateColumn: AnyPgColumn,
  before: NewsCursor | undefined
): SQL | undefined {
  if (!before) {
    return undefined;
  }

  return sql`(${dateColumn}, ${newsPosts.id}) < (${before.date.toISOString()}::timestamptz, ${before.id}::uuid)`;
}

interface ListPublishedNewsPostsProps {
  db: Transaction | DbClient;
  currentDate: Date;
  before: NewsCursor | undefined;
  limit: number;
}

export async function listPublishedNewsPosts({
  db,
  currentDate,
  before,
  limit,
}: ListPublishedNewsPostsProps): Promise<NewsPostSummaryRow[]> {
  return db
    .select(newsPostSummaryColumns)
    .from(newsPosts)
    .where(
      and(isPublishedCondition(currentDate), isBeforeCursorCondition(newsPosts.publishedAt, before))
    )
    .orderBy(desc(newsPosts.publishedAt), desc(newsPosts.id))
    .limit(limit);
}

interface GetPublishedNewsPostByIdProps {
  db: Transaction | DbClient;
  newsId: string;
  currentDate: Date;
}

export async function getPublishedNewsPostById({
  db,
  newsId,
  currentDate,
}: GetPublishedNewsPostByIdProps): Promise<PublicNewsPostRow | null> {
  const rows = await db
    .select(publicNewsPostColumns)
    .from(newsPosts)
    .where(and(eq(newsPosts.id, newsId), isPublishedCondition(currentDate)))
    .limit(1);

  return rows[0] ?? null;
}

interface ListNewsPostsForAdminProps {
  db: Transaction | DbClient;
  before: NewsCursor | undefined;
  limit: number;
}

// Ordered by creation date, because drafts have no publication date.
export async function listNewsPostsForAdmin({
  db,
  before,
  limit,
}: ListNewsPostsForAdminProps): Promise<AdminNewsPostRow[]> {
  return db
    .select(adminNewsPostColumns)
    .from(newsPosts)
    .where(and(isNull(newsPosts.deletedAt), isBeforeCursorCondition(newsPosts.createdAt, before)))
    .orderBy(desc(newsPosts.createdAt), desc(newsPosts.id))
    .limit(limit);
}

interface CreateNewsPostProps {
  db: Transaction | DbClient;
  authorUserId: string;
  values: NewsPostValues;
}

export async function createNewsPost({
  db,
  authorUserId,
  values,
}: CreateNewsPostProps): Promise<AdminNewsPostRow> {
  const rows = await db
    .insert(newsPosts)
    .values({ ...values, authorUserId })
    .returning(adminNewsPostColumns);

  return rows[0];
}

interface UpdateNewsPostProps {
  db: Transaction | DbClient;
  newsId: string;
  values: Partial<NewsPostValues>;
  shouldResetPublishedEvent: boolean;
}

export async function updateNewsPost({
  db,
  newsId,
  values,
  shouldResetPublishedEvent,
}: UpdateNewsPostProps): Promise<AdminNewsPostRow | null> {
  const rows = await db
    .update(newsPosts)
    .set({ ...values, ...(shouldResetPublishedEvent ? { publishedEventSentAt: null } : {}) })
    .where(and(eq(newsPosts.id, newsId), isNull(newsPosts.deletedAt)))
    .returning(adminNewsPostColumns);

  return rows[0] ?? null;
}

interface SoftDeleteNewsPostProps {
  db: Transaction | DbClient;
  newsId: string;
  deletedAt: Date;
}

export async function softDeleteNewsPost({
  db,
  newsId,
  deletedAt,
}: SoftDeleteNewsPostProps): Promise<boolean> {
  const rows = await db
    .update(newsPosts)
    .set({ deletedAt })
    .where(and(eq(newsPosts.id, newsId), isNull(newsPosts.deletedAt)))
    .returning({ id: newsPosts.id });

  return rows.length > 0;
}

interface ClaimNewsPostsToAnnounceProps {
  db: Transaction | DbClient;
  currentDate: Date;
}

// A single UPDATE, so the API and the worker never claim the same post twice.
export async function claimNewsPostsToAnnounce({
  db,
  currentDate,
}: ClaimNewsPostsToAnnounceProps): Promise<NewsPostToAnnounceRow[]> {
  return db
    .update(newsPosts)
    .set({
      publishedEventSentAt: currentDate,
      // Keep the value: sending the event is not an edit of the post.
      updatedAt: sql`${newsPosts.updatedAt}`,
    })
    .where(and(isPublishedCondition(currentDate), isNull(newsPosts.publishedEventSentAt)))
    .returning({
      id: newsPosts.id,
      title: newsPosts.title,
      summary: newsPosts.summary,
      publishedAt: newsPosts.publishedAt,
    });
}

interface ReleaseNewsPostToAnnounceProps {
  db: Transaction | DbClient;
  newsId: string;
  claimedAt: Date;
}

export async function releaseNewsPostToAnnounce({
  db,
  newsId,
  claimedAt,
}: ReleaseNewsPostToAnnounceProps): Promise<void> {
  await db
    .update(newsPosts)
    .set({ publishedEventSentAt: null, updatedAt: sql`${newsPosts.updatedAt}` })
    .where(and(eq(newsPosts.id, newsId), eq(newsPosts.publishedEventSentAt, claimedAt)));
}
