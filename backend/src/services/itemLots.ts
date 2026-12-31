import { type StoreItem } from "@/db/schema";
import { PLAYER_PRIZE_VIP_LIFETIME_SECONDS } from "@/config/vip";
import { type ItemLotExpiry, type ItemLotRow } from "@/repositories/itemLots";

export type ItemLotExpiryType = "never" | "fixed_date" | "end_of_next_season";

// A lot as the clients see it, in the inventories and in the notifications.
export interface ItemLot {
  quantity: number;
  // With "end_of_next_season", null while the next season has no dates.
  expiresAt: Date | null;
  expiryType: ItemLotExpiryType;
}

export interface InventoryItem {
  id: string;
  name: string;
  type: StoreItem["type"];
  durationSeconds: number | null;
  quantity: number; // The sum of the lots
  lots: ItemLot[];
}

export interface Inventory {
  items: InventoryItem[];
  expiredItems: InventoryItem[];
}

export function getPlayerPrizeVipExpiry(receivedAt: Date): ItemLotExpiry {
  return {
    expiresAt: new Date(receivedAt.getTime() + PLAYER_PRIZE_VIP_LIFETIME_SECONDS * 1000),
    expiresAfterSeasonId: null,
  };
}

export function toItemLot({
  quantity,
  expiresAt,
  expiresAfterSeasonId,
}: ItemLotExpiry & { quantity: number }): ItemLot {
  if (expiresAfterSeasonId) {
    return { quantity, expiresAt, expiryType: "end_of_next_season" };
  }

  return { quantity, expiresAt, expiryType: expiresAt ? "fixed_date" : "never" };
}

export function isLotExpired({ expiresAt }: Pick<ItemLotExpiry, "expiresAt">, now: Date): boolean {
  return expiresAt !== null && expiresAt.getTime() <= now.getTime();
}

export interface TakenLot {
  lot: ItemLotRow;
  quantity: number;
}

interface TakeFromLotsProps {
  lots: ItemLotRow[]; // Not expired, first the one that expires first
  quantity: number;
}

// Returns null when the lots do not have the whole quantity.
export function takeFromLots({ lots, quantity }: TakeFromLotsProps): TakenLot[] | null {
  const takenLots: TakenLot[] = [];
  let missingQuantity = quantity;

  for (const lot of lots) {
    if (missingQuantity === 0) {
      break;
    }

    const takenQuantity = Math.min(lot.quantity, missingQuantity);
    takenLots.push({ lot, quantity: takenQuantity });
    missingQuantity -= takenQuantity;
  }

  return missingQuantity === 0 ? takenLots : null;
}

export function sumLotQuantities(lots: Array<{ quantity: number }>): number {
  return lots.reduce((total, lot) => total + lot.quantity, 0);
}

type InventoryLotRow = Omit<ItemLotRow, "id"> &
  Pick<StoreItem, "name" | "type" | "durationSeconds"> & { itemId: string };

function groupLotsByItem(lotRows: InventoryLotRow[]): InventoryItem[] {
  const itemById = new Map<string, InventoryItem>();

  for (const { itemId, name, type, durationSeconds, ...lotRow } of lotRows) {
    const item = itemById.get(itemId) ?? {
      id: itemId,
      name,
      type,
      durationSeconds,
      quantity: 0,
      lots: [],
    };
    item.quantity += lotRow.quantity;
    item.lots.push(toItemLot(lotRow));
    itemById.set(itemId, item);
  }

  return [...itemById.values()];
}

// The expired lots are apart, so `items` only has what can be used.
export function buildInventory(lotRows: InventoryLotRow[], now: Date): Inventory {
  return {
    items: groupLotsByItem(lotRows.filter((lotRow) => !isLotExpired(lotRow, now))),
    expiredItems: groupLotsByItem(lotRows.filter((lotRow) => isLotExpired(lotRow, now))),
  };
}
