import { and, asc, eq, gt, gte, sql } from "drizzle-orm";
import { playerItems, storeItems, type PlayerItem, type StoreItem } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import {
  buildLotExpiresAt,
  buildLotOrder,
  getLotConflictTarget,
  NEVER_EXPIRES,
  type ItemLotExpiry,
  type ItemLotRow,
} from "@/repositories/itemLots";

export type PlayerItemQuantityRow = Pick<PlayerItem, "playerId" | "itemId" | "quantity">;
// One row for each lot, so an item can be in more than one row.
export type PlayerInventoryLotRow = Pick<StoreItem, "name" | "type" | "durationSeconds"> &
  Omit<ItemLotRow, "id"> & { itemId: StoreItem["id"] };
export type PlayerOwnedItemByTypeForUpdateRow = Pick<
  PlayerItem,
  "playerId" | "itemId" | "quantity"
> &
  Pick<StoreItem, "type">;

type DbClient = (typeof import("@/lib/drizzle"))["db"];

interface ListPlayerInventoryLotsByPlayerIdProps {
  db: Transaction | DbClient;
  playerId: string;
}

export async function listPlayerInventoryLotsByPlayerId({
  db,
  playerId,
}: ListPlayerInventoryLotsByPlayerIdProps): Promise<PlayerInventoryLotRow[]> {
  return db
    .select({
      itemId: storeItems.id,
      name: storeItems.name,
      type: storeItems.type,
      durationSeconds: storeItems.durationSeconds,
      quantity: playerItems.quantity,
      expiresAt: buildLotExpiresAt({ db, lotsTable: playerItems }),
      expiresAfterSeasonId: playerItems.expiresAfterSeasonId,
    })
    .from(playerItems)
    .innerJoin(storeItems, eq(playerItems.itemId, storeItems.id))
    .where(and(eq(playerItems.playerId, playerId), gt(playerItems.quantity, 0)))
    .orderBy(asc(storeItems.name), ...buildLotOrder({ db, lotsTable: playerItems }));
}

interface GetPlayerOwnedItemByTypeForUpdateProps {
  db: Transaction;
  playerId: string;
  itemType: StoreItem["type"];
}

// Locks only the player's own row: the store item is shared by every player and must stay unlocked.
export async function getPlayerOwnedItemByTypeForUpdate({
  db,
  playerId,
  itemType,
}: GetPlayerOwnedItemByTypeForUpdateProps): Promise<PlayerOwnedItemByTypeForUpdateRow | null> {
  const result = await db.execute(sql`
    select
      ${playerItems.playerId} as "playerId",
      ${playerItems.itemId} as "itemId",
      ${playerItems.quantity} as "quantity",
      ${storeItems.type} as "type"
    from ${playerItems}
    inner join ${storeItems}
      on ${playerItems.itemId} = ${storeItems.id}
    where ${playerItems.playerId} = ${playerId}
      and ${storeItems.type} = ${itemType}
      and ${playerItems.quantity} > 0
    limit 1
    for update of ${playerItems}
  `);

  return (result.rows[0] as PlayerOwnedItemByTypeForUpdateRow | undefined) ?? null;
}

interface UpsertPlayerItemQuantityIncreaseProps {
  db: Transaction;
  playerId: string;
  itemId: string;
  quantityToIncrease: number;
  expiry?: ItemLotExpiry; // Never expires when omitted
}

// Items with the same expiry are kept in the same lot.
export async function upsertPlayerItemQuantityIncrease({
  db,
  playerId,
  itemId,
  quantityToIncrease,
  expiry = NEVER_EXPIRES,
}: UpsertPlayerItemQuantityIncreaseProps): Promise<PlayerItemQuantityRow> {
  const { expiryColumns, targetWhere } = getLotConflictTarget(playerItems, expiry);
  const rows = await db
    .insert(playerItems)
    .values({
      playerId,
      itemId,
      quantity: quantityToIncrease,
      ...expiry,
    })
    .onConflictDoUpdate({
      target: [playerItems.playerId, playerItems.itemId, ...expiryColumns],
      targetWhere,
      set: {
        quantity: sql<number>`${playerItems.quantity} + ${quantityToIncrease}`,
        updatedAt: sql`now()`,
      },
    })
    .returning({
      playerId: playerItems.playerId,
      itemId: playerItems.itemId,
      quantity: playerItems.quantity,
    });

  return rows[0];
}

interface ListPlayerItemLotsForUpdateProps {
  db: Transaction;
  playerId: string;
  itemId: string;
}

// Expired lots included. First the one that expires first.
export async function listPlayerItemLotsForUpdate({
  db,
  playerId,
  itemId,
}: ListPlayerItemLotsForUpdateProps): Promise<ItemLotRow[]> {
  return db
    .select({
      id: playerItems.id,
      quantity: playerItems.quantity,
      expiresAt: buildLotExpiresAt({ db, lotsTable: playerItems }),
      expiresAfterSeasonId: playerItems.expiresAfterSeasonId,
    })
    .from(playerItems)
    .where(
      and(
        eq(playerItems.playerId, playerId),
        eq(playerItems.itemId, itemId),
        gt(playerItems.quantity, 0)
      )
    )
    .orderBy(...buildLotOrder({ db, lotsTable: playerItems }))
    .for("update", { of: playerItems });
}

interface DecrementPlayerItemLotProps {
  db: Transaction;
  lotId: string;
  quantityToDecrease: number;
}

export async function decrementPlayerItemLot({
  db,
  lotId,
  quantityToDecrease,
}: DecrementPlayerItemLotProps): Promise<PlayerItemQuantityRow | null> {
  const rows = await db
    .update(playerItems)
    .set({
      quantity: sql<number>`${playerItems.quantity} - ${quantityToDecrease}`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(playerItems.id, lotId), gte(playerItems.quantity, quantityToDecrease)))
    .returning({
      playerId: playerItems.playerId,
      itemId: playerItems.itemId,
      quantity: playerItems.quantity,
    });

  return rows[0] ?? null;
}

interface DecrementPlayerItemQuantityProps {
  db: Transaction;
  playerId: string;
  itemId: string;
  quantityToDecrease: number;
}

// Only for items that never expire, which are always in one lot.
export async function decrementPlayerItemQuantity({
  db,
  playerId,
  itemId,
  quantityToDecrease,
}: DecrementPlayerItemQuantityProps): Promise<PlayerItemQuantityRow | null> {
  const rows = await db
    .update(playerItems)
    .set({
      quantity: sql<number>`${playerItems.quantity} - ${quantityToDecrease}`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(playerItems.playerId, playerId),
        eq(playerItems.itemId, itemId),
        sql`${playerItems.quantity} >= ${quantityToDecrease}`
      )
    )
    .returning({
      playerId: playerItems.playerId,
      itemId: playerItems.itemId,
      quantity: playerItems.quantity,
    });

  return rows[0] ?? null;
}
