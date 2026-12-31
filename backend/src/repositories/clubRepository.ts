import { and, asc, count, eq, ilike, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import {
  clubMembers,
  clubs,
  competitionClubs,
  matches,
  type Club,
  type NewClub,
} from "@/db/schema";
import { db } from "@/lib/drizzle";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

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

interface ListActiveClubsProps {
  db: Transaction | DbClient;
}

export async function listActiveClubs({ db }: ListActiveClubsProps): Promise<ClubNameRow[]> {
  return db.select({ id: clubs.id, name: clubs.name }).from(clubs).where(isNull(clubs.deletedAt));
}

export type ClubSummaryRow = Pick<
  Club,
  "id" | "name" | "logoUrl" | "stadium" | "region" | "primaryColor" | "secondaryColor" | "kit"
>;

const CLUB_SUMMARY_COLUMNS = {
  id: clubs.id,
  name: clubs.name,
  logoUrl: clubs.logoUrl,
  stadium: clubs.stadium,
  region: clubs.region,
  primaryColor: clubs.primaryColor,
  secondaryColor: clubs.secondaryColor,
  kit: clubs.kit,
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

interface TransferMarketClubsFilter {
  playerClubId: string;
  search: string | undefined;
}

function buildTransferMarketClubsFilter({ playerClubId, search }: TransferMarketClubsFilter) {
  // %, _ and \ are wildcards in LIKE, so they are escaped to be searched as plain text.
  const escapedSearch = search?.replace(/[\\%_]/g, "\\$&");

  return and(
    isNull(clubs.deletedAt),
    ne(clubs.id, playerClubId),
    escapedSearch ? ilike(clubs.name, `%${escapedSearch}%`) : undefined
  );
}

interface ListTransferMarketClubsProps extends TransferMarketClubsFilter {
  limit: number;
  offset: number;
}

export async function listTransferMarketClubs({
  playerClubId,
  search,
  limit,
  offset,
}: ListTransferMarketClubsProps): Promise<ClubPreviewRow[]> {
  return db
    .select({
      id: clubs.id,
      name: clubs.name,
      logoUrl: clubs.logoUrl,
    })
    .from(clubs)
    .where(buildTransferMarketClubsFilter({ playerClubId, search }))
    .orderBy(asc(clubs.name))
    .limit(limit)
    .offset(offset);
}

export async function countTransferMarketClubs({
  playerClubId,
  search,
}: TransferMarketClubsFilter): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(clubs)
    .where(buildTransferMarketClubsFilter({ playerClubId, search }));

  return result.total;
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

interface UpsertClubsByNameProps {
  db: Transaction;
  clubs: NewClub[];
}

export interface UpsertedClubRow {
  name: string;
  wasInserted: boolean;
}

// Returns only the clubs that were inserted or that had some value changed.
export async function upsertClubsByName({
  db,
  clubs: clubsToUpsert,
}: UpsertClubsByNameProps): Promise<UpsertedClubRow[]> {
  return db
    .insert(clubs)
    .values(clubsToUpsert)
    .onConflictDoUpdate({
      target: clubs.name,
      set: {
        stadium: sql`excluded.stadium`,
        city: sql`excluded.city`,
        region: sql`excluded.region`,
        logoUrl: sql`excluded.logo_url`,
        primaryColor: sql`excluded.primary_color`,
        secondaryColor: sql`excluded.secondary_color`,
        kit: sql`excluded.kit`,
      },
      setWhere: sql`
        (${clubs.stadium}, ${clubs.city}, ${clubs.region}, ${clubs.logoUrl}, ${clubs.primaryColor}, ${clubs.secondaryColor}, ${clubs.kit})
        is distinct from
        (excluded.stadium, excluded.city, excluded.region, excluded.logo_url, excluded.primary_color, excluded.secondary_color, excluded.kit)
      `,
    })
    .returning({
      name: clubs.name,
      // xmax is only zero on rows that did not exist before this statement.
      wasInserted: sql<boolean>`(xmax = 0)`,
    });
}

interface DeleteUnusedClubsByNamesProps {
  db: Transaction;
  clubNames: string[];
}

interface DeleteUnusedClubsByNamesResult {
  deletedClubNames: string[];
  keptClubNames: string[];
}

// Deletes the clubs that never had a member (current or past), a match or a competition.
export async function deleteUnusedClubsByNames({
  db,
  clubNames,
}: DeleteUnusedClubsByNamesProps): Promise<DeleteUnusedClubsByNamesResult> {
  // The lock stops a player from joining between the check and the (cascading) delete.
  const lockedClubs = await db
    .select({ id: clubs.id, name: clubs.name })
    .from(clubs)
    .where(inArray(clubs.name, clubNames))
    .orderBy(clubs.name)
    .for("update");

  const deletedClubs = await db
    .delete(clubs)
    .where(
      and(
        inArray(
          clubs.id,
          lockedClubs.map((club) => club.id)
        ),
        notExists(
          db
            .select({ id: clubMembers.id })
            .from(clubMembers)
            .where(eq(clubMembers.clubId, clubs.id))
        ),
        notExists(
          db
            .select({ id: matches.id })
            .from(matches)
            .where(
              or(
                eq(matches.clubHomeId, clubs.id),
                eq(matches.clubAwayId, clubs.id),
                eq(matches.winnerClubId, clubs.id)
              )
            )
        ),
        notExists(
          db
            .select({ id: competitionClubs.id })
            .from(competitionClubs)
            .where(eq(competitionClubs.clubId, clubs.id))
        )
      )
    )
    .returning({ name: clubs.name });

  const deletedClubNames = deletedClubs.map((club) => club.name);

  return {
    deletedClubNames,
    keptClubNames: lockedClubs
      .map((club) => club.name)
      .filter((clubName) => !deletedClubNames.includes(clubName)),
  };
}
