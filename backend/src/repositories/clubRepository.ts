import { and, asc, count, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { clubs, type Club } from "@/db/schema";
import { db } from "@/lib/drizzle";
import { Transaction } from "@/lib/drizzle";

export type ClubPreviewRow = Pick<Club, "id" | "name" | "logoUrl">;
export type ClubIdRow = Pick<Club, "id">;
export type ClubCoinsRow = Pick<Club, "id" | "coins">;

export async function getClubById(clubId: string): Promise<ClubIdRow | null> {
  const rows = await db
    .select({
      id: clubs.id,
    })
    .from(clubs)
    .where(and(eq(clubs.id, clubId), isNull(clubs.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

export async function getClubCoinsById(clubId: string): Promise<ClubCoinsRow | null> {
  const rows = await db
    .select({
      id: clubs.id,
      coins: clubs.coins,
    })
    .from(clubs)
    .where(and(eq(clubs.id, clubId), isNull(clubs.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

export async function getClubsByIds(clubIds: string[]): Promise<ClubPreviewRow[]> {
  const clubsQuery = await db
    .select({
      id: clubs.id,
      name: clubs.name,
      logoUrl: clubs.logoUrl,
    })
    .from(clubs)
    .where(inArray(clubs.id, clubIds));

  return clubsQuery;
}

export type ClubNameRow = Pick<Club, "id" | "name">;

export async function listActiveClubs(): Promise<ClubNameRow[]> {
  return db.select({ id: clubs.id, name: clubs.name }).from(clubs).where(isNull(clubs.deletedAt));
}

export type ClubSummaryRow = Pick<
  Club,
  "id" | "name" | "logoUrl" | "stadium" | "region" | "primaryColor" | "secondaryColor"
>;

const CLUB_SUMMARY_COLUMNS = {
  id: clubs.id,
  name: clubs.name,
  logoUrl: clubs.logoUrl,
  stadium: clubs.stadium,
  region: clubs.region,
  primaryColor: clubs.primaryColor,
  secondaryColor: clubs.secondaryColor,
};

function buildActiveClubsFilter(search: string | undefined) {
  // %, _ and \ are wildcards in LIKE, so they are escaped to be searched as plain text.
  const escapedSearch = search?.replace(/[\\%_]/g, "\\$&");

  return and(
    isNull(clubs.deletedAt),
    escapedSearch ? ilike(clubs.name, `%${escapedSearch}%`) : undefined
  );
}

interface ListActiveClubSummariesProps {
  search: string | undefined;
  limit: number;
  offset: number;
}

export async function listActiveClubSummaries({
  search,
  limit,
  offset,
}: ListActiveClubSummariesProps): Promise<ClubSummaryRow[]> {
  return db
    .select(CLUB_SUMMARY_COLUMNS)
    .from(clubs)
    .where(buildActiveClubsFilter(search))
    .orderBy(asc(clubs.name))
    .limit(limit)
    .offset(offset);
}

export async function countActiveClubs(search: string | undefined): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(clubs)
    .where(buildActiveClubsFilter(search));

  return result.total;
}

export async function getClubSummaryById(clubId: string): Promise<ClubSummaryRow | null> {
  const rows = await db
    .select(CLUB_SUMMARY_COLUMNS)
    .from(clubs)
    .where(and(eq(clubs.id, clubId), isNull(clubs.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

interface GetClubCoinsForUpdateProps {
  db: Transaction;
  clubId: string;
}

interface GetClubByIdForUpdateProps {
  db: Transaction;
  clubId: string;
}

export async function getClubByIdForUpdate({
  db,
  clubId,
}: GetClubByIdForUpdateProps): Promise<ClubIdRow | null> {
  const result = await db.execute(sql`
    select
      ${clubs.id} as "id"
    from ${clubs}
    where ${clubs.id} = ${clubId}
      and ${clubs.deletedAt} is null
    limit 1
    for update
  `);

  return (result.rows[0] as ClubIdRow | undefined) ?? null;
}

export async function getClubCoinsForUpdate({
  db,
  clubId,
}: GetClubCoinsForUpdateProps): Promise<ClubCoinsRow | null> {
  const result = await db.execute(sql`
    select
      ${clubs.id} as "id",
      ${clubs.coins} as "coins"
    from ${clubs}
    where ${clubs.id} = ${clubId}
      and ${clubs.deletedAt} is null
    limit 1
    for update
  `);

  return (result.rows[0] as ClubCoinsRow | undefined) ?? null;
}

interface DecrementClubCoinsProps {
  db: Transaction;
  clubId: string;
  amount: number;
}

export async function decrementClubCoins({
  db,
  clubId,
  amount,
}: DecrementClubCoinsProps): Promise<ClubCoinsRow | null> {
  const result = await db.execute(sql`
    update ${clubs}
    set "coins" = ${clubs.coins} - ${amount}
    where ${clubs.id} = ${clubId}
      and ${clubs.deletedAt} is null
      and ${clubs.coins} >= ${amount}
    returning
      ${clubs.id} as "id",
      ${clubs.coins} as "coins"
  `);

  return (result.rows[0] as ClubCoinsRow | undefined) ?? null;
}
