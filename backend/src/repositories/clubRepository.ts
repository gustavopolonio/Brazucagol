import { and, eq, inArray, isNull, sql } from "drizzle-orm";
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

interface IncrementClubCoinsProps {
  db: Transaction;
  clubId: string;
  amount: number;
}

export async function incrementClubCoins({
  db,
  clubId,
  amount,
}: IncrementClubCoinsProps): Promise<ClubCoinsRow | null> {
  const rows = await db
    .update(clubs)
    .set({ coins: sql`${clubs.coins} + ${amount}` })
    .where(and(eq(clubs.id, clubId), isNull(clubs.deletedAt)))
    .returning({ id: clubs.id, coins: clubs.coins });

  return rows[0] ?? null;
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
