import type { CoinStoreItem, PlayerPurchase, StoreCatalogItem } from "@/lib/store-api";

import { formatBrasiliaDateTime } from "../../lib/brasiliaTime.ts";
import { formatGameCoins, realMoneyFormatter } from "./store-utils.ts";

const STORE_ITEM_GROUPS = ["vip", "transfer_pass", "avatar_item", "other"] as const;

/** The types of the API that the app knows, and one for the others. */
export type StoreItemGroup = (typeof STORE_ITEM_GROUPS)[number];

export type PurchaseRow = {
  dateText: string;
  id: string;
  priceText: string;
  title: string;
};

export function getStoreItemGroup(itemType: string): StoreItemGroup {
  return STORE_ITEM_GROUPS.find((group) => group === itemType) ?? "other";
}

/** Only the groups with items, each one in the order of the API. */
export function groupStoreItems(
  items: StoreCatalogItem[],
): { group: StoreItemGroup; items: StoreCatalogItem[] }[] {
  return STORE_ITEM_GROUPS.map((group) => ({
    group,
    items: items.filter(({ type }) => getStoreItemGroup(type) === group),
  })).filter((storeGroup) => storeGroup.items.length > 0);
}

export function formatCoinsText(coins: number): string {
  return `${formatGameCoins(coins)} ${coins === 1 ? "moeda" : "moedas"}`;
}

/** Why the player cannot pay for one of this item, or `null`. */
export function getMissingCoinsText({ coinPrice }: CoinStoreItem, coins: number): string | null {
  const missingCoins = coinPrice - coins;

  return missingCoins > 0
    ? `Moedas insuficientes: ${missingCoins === 1 ? "falta" : "faltam"} ${formatCoinsText(missingCoins)}.`
    : null;
}

export function getAffordableQuantity({ coinPrice }: CoinStoreItem, coins: number): number {
  return coinPrice > 0 ? Math.floor(coins / coinPrice) : 1;
}

export function toPurchaseRow({
  id,
  name,
  paymentMethod,
  purchasedAt,
  quantity,
  unitPrice,
}: PlayerPurchase): PurchaseRow {
  const totalPrice = unitPrice * quantity;

  return {
    dateText: formatBrasiliaDateTime(new Date(purchasedAt)),
    id,
    priceText: paymentMethod === "coins" ? formatCoinsText(totalPrice) : realMoneyFormatter.format(totalPrice / 100),
    title: `${name} x${quantity.toLocaleString("pt-BR")}`,
  };
}
