import { and, asc, eq, gt, gte, sql } from "drizzle-orm";
import { clubItems, storeItems, type ClubItem, type StoreItem } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import {
  buildLotExpiresAt,
  buildLotIsNotExpired,
  buildLotOrder,
  getLotConflictTarget,
  NEVER_EXPIRES,
  type ItemLotExpiry,
  type ItemLotRow,
} from "@/repositories/itemLots";

export type ClubItemQuantityRow = Pick<ClubItem, "clubId" | "itemId" | "quantity">;
// One row for each lot, so an item can be in more than one row.
export type ClubInventoryLotRow = Pick<StoreItem, "name" | "type" | "durationSeconds"> &
  Omit<ItemLotRow, "id"> & { itemId: StoreItem["id"] };

type DbClient = (typeof import("@/lib/drizzle"))["db"];

interface ListClubInventoryLotsByClubIdProps {
  db: Transaction | DbClient;
  clubId: string;
}

export async function listClubInventoryLotsByClubId({
  db,
  clubId,
}: ListClubInventoryLotsByClubIdProps): Promise<ClubInventoryLotRow[]> {
  return db
    .select({
      itemId: storeItems.id,
      name: storeItems.name,
      type: storeItems.type,
      durationSeconds: storeItems.durationSeconds,
      quantity: clubItems.quantity,
      expiresAt: buildLotExpiresAt({ db, lotsTable: clubItems }),
      expiresAfterSeasonId: clubItems.expiresAfterSeasonId,
    })
    .from(clubItems)
    .innerJoin(storeItems, eq(clubItems.itemId, storeItems.id))
    .where(and(eq(clubItems.clubId, clubId), gt(clubItems.quantity, 0)))
    .orderBy(asc(storeItems.name), ...buildLotOrder({ db, lotsTable: clubItems }));
}

interface GetClubVipsCountProps {
  db: Transaction | DbClient;
  clubId: string;
  now: Date;
}

// The VIPs that can still be given: the expired ones do not count.
export async function getClubVipsCount({
  db,
  clubId,
  now,
}: GetClubVipsCountProps): Promise<number> {
  const [result] = await db
    .select({ vipsCount: sql<number>`coalesce(sum(${clubItems.quantity}), 0)::int` })
    .from(clubItems)
    .innerJoin(storeItems, eq(clubItems.itemId, storeItems.id))
    .where(
      and(
        eq(clubItems.clubId, clubId),
        eq(storeItems.type, "vip"),
        buildLotIsNotExpired({ db, lotsTable: clubItems, now })
      )
    );

  return result.vipsCount;
}

interface ListClubItemLotsForUpdateProps {
  db: Transaction;
  clubId: string;
  itemId: string;
}

// Expired lots included. First the one that expires first.
export async function listClubItemLotsForUpdate({
  db,
  clubId,
  itemId,
}: ListClubItemLotsForUpdateProps): Promise<ItemLotRow[]> {
  return db
    .select({
      id: clubItems.id,
      quantity: clubItems.quantity,
      expiresAt: buildLotExpiresAt({ db, lotsTable: clubItems }),
      expiresAfterSeasonId: clubItems.expiresAfterSeasonId,
    })
    .from(clubItems)
    .where(
      and(eq(clubItems.clubId, clubId), eq(clubItems.itemId, itemId), gt(clubItems.quantity, 0))
    )
    .orderBy(...buildLotOrder({ db, lotsTable: clubItems }))
    .for("update", { of: clubItems });
}

interface DecrementClubItemLotProps {
  db: Transaction;
  lotId: string;
  quantityToDecrease: number;
}

export async function decrementClubItemLot({
  db,
  lotId,
  quantityToDecrease,
}: DecrementClubItemLotProps): Promise<ClubItemQuantityRow | null> {
  const rows = await db
    .update(clubItems)
    .set({
      quantity: sql<number>`${clubItems.quantity} - ${quantityToDecrease}`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(clubItems.id, lotId), gte(clubItems.quantity, quantityToDecrease)))
    .returning({
      clubId: clubItems.clubId,
      itemId: clubItems.itemId,
      quantity: clubItems.quantity,
    });

  return rows[0] ?? null;
}

interface UpsertClubItemQuantityIncreaseProps {
  db: Transaction;
  clubId: string;
  itemId: string;
  quantityToIncrease: number;
  expiry?: ItemLotExpiry; // Never expires when omitted
}

// Items with the same expiry are kept in the same lot.
export async function upsertClubItemQuantityIncrease({
  db,
  clubId,
  itemId,
  quantityToIncrease,
  expiry = NEVER_EXPIRES,
}: UpsertClubItemQuantityIncreaseProps): Promise<ClubItemQuantityRow> {
  const { expiryColumns, targetWhere } = getLotConflictTarget(clubItems, expiry);
  const rows = await db
    .insert(clubItems)
    .values({
      clubId,
      itemId,
      quantity: quantityToIncrease,
      ...expiry,
    })
    .onConflictDoUpdate({
      target: [clubItems.clubId, clubItems.itemId, ...expiryColumns],
      targetWhere,
      set: {
        quantity: sql<number>`${clubItems.quantity} + ${quantityToIncrease}`,
        updatedAt: sql`now()`,
      },
    })
    .returning({
      clubId: clubItems.clubId,
      itemId: clubItems.itemId,
      quantity: clubItems.quantity,
    });

  return rows[0];
}

interface DecrementClubItemQuantityProps {
  db: Transaction;
  clubId: string;
  itemId: string;
  quantityToDecrease: number;
}

// Only for items that never expire, which are always in one lot.
export async function decrementClubItemQuantity({
  db,
  clubId,
  itemId,
  quantityToDecrease,
}: DecrementClubItemQuantityProps): Promise<ClubItemQuantityRow | null> {
  const rows = await db
    .update(clubItems)
    .set({
      quantity: sql<number>`${clubItems.quantity} - ${quantityToDecrease}`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(clubItems.clubId, clubId),
        eq(clubItems.itemId, itemId),
        sql`${clubItems.quantity} >= ${quantityToDecrease}`
      )
    )
    .returning({
      clubId: clubItems.clubId,
      itemId: clubItems.itemId,
      quantity: clubItems.quantity,
    });

  return rows[0] ?? null;
}
