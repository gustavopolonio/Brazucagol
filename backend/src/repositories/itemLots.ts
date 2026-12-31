import { eq, gt, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { clubItems, playerItems, seasons, type PlayerItem } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];
type ItemLotsTable = typeof playerItems | typeof clubItems;

// How a lot is stored: at most one of the two is set, and it never expires when both are null.
export type ItemLotExpiry = Pick<PlayerItem, "expiresAt" | "expiresAfterSeasonId">;

export const NEVER_EXPIRES: ItemLotExpiry = { expiresAt: null, expiresAfterSeasonId: null };

// Here `expiresAt` is the real date also for the lots that expire with a season. With
// `expiresAfterSeasonId`, null means that the next season has no dates yet.
export type ItemLotRow = Pick<PlayerItem, "id" | "quantity" | "expiresAt" | "expiresAfterSeasonId">;

interface BuildLotExpiresAtProps {
  db: Transaction | DbClient;
  lotsTable: ItemLotsTable;
}

// The next season is found by its date, because a season created by hand has no `previousSeasonId`.
export function buildLotExpiresAt({ db, lotsTable }: BuildLotExpiresAtProps): SQL<Date | null> {
  const wonSeasons = alias(seasons, "won_seasons");
  const nextSeasons = alias(seasons, "next_seasons");
  const nextSeasonEndsAt = db
    .select({ endsAt: nextSeasons.endsAt })
    .from(wonSeasons)
    .innerJoin(nextSeasons, gt(nextSeasons.startsAt, wonSeasons.startsAt))
    .where(eq(wonSeasons.id, lotsTable.expiresAfterSeasonId))
    .orderBy(nextSeasons.startsAt)
    .limit(1);

  return sql<Date | null>`coalesce(${lotsTable.expiresAt}, ${nextSeasonEndsAt})`.mapWith(
    lotsTable.expiresAt
  );
}

// First the lot that expires first. A lot without a date yet expires after all the ones with a date,
// and before the ones that never expire.
export function buildLotOrder({ db, lotsTable }: BuildLotExpiresAtProps): SQL[] {
  return [
    sql`${buildLotExpiresAt({ db, lotsTable })} asc nulls last`,
    sql`${lotsTable.expiresAfterSeasonId} is null`,
    sql`${lotsTable.id}`,
  ];
}

interface BuildLotIsNotExpiredProps extends BuildLotExpiresAtProps {
  now: Date;
}

export function buildLotIsNotExpired({ db, lotsTable, now }: BuildLotIsNotExpiredProps) {
  const lotExpiresAt = buildLotExpiresAt({ db, lotsTable });

  return or(isNull(lotExpiresAt), gt(lotExpiresAt, now));
}

// The unique index that joins items of the same kind and expiry in one lot
export function getLotConflictTarget(lotsTable: ItemLotsTable, expiry: ItemLotExpiry) {
  if (expiry.expiresAt) {
    return { expiryColumns: [lotsTable.expiresAt] };
  }

  if (expiry.expiresAfterSeasonId) {
    return { expiryColumns: [lotsTable.expiresAfterSeasonId] };
  }

  return {
    expiryColumns: [],
    targetWhere: sql`${lotsTable.expiresAt} is null and ${lotsTable.expiresAfterSeasonId} is null`,
  };
}
