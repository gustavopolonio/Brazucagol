import type { StoreItem, StoreItemType } from "@/components/store/store-data";

export type CartPaymentMethod = "real_money" | "coins";

export type CartItem = {
  item: StoreItem;
  paymentMethod: CartPaymentMethod;
  quantity: number;
};

export type CartQuantities = Record<string, number>;

export const realMoneyFormatter = new Intl.NumberFormat("pt-BR", {
  currency: "BRL",
  style: "currency",
});

const numberFormatter = new Intl.NumberFormat("pt-BR");

export function groupStoreItemsByType(
  items: StoreItem[],
): Record<StoreItemType, StoreItem[]> {
  return {
    vip: items.filter((storeItem) => storeItem.type === "vip"),
    transfer_pass: items.filter((storeItem) => storeItem.type === "transfer_pass"),
  };
}

export function getCartItems(
  storeItems: StoreItem[],
  cartQuantities: CartQuantities,
): CartItem[] {
  return storeItems.flatMap((storeItem) => {
    const realMoneyQuantity = cartQuantities[getCartQuantityKey(storeItem.id, "real_money")] ?? 0;
    const coinQuantity = cartQuantities[getCartQuantityKey(storeItem.id, "coins")] ?? 0;
    const cartItems: CartItem[] = [];

    if (realMoneyQuantity > 0) {
      cartItems.push({
        item: storeItem,
        paymentMethod: "real_money",
        quantity: realMoneyQuantity,
      });
    }

    if (storeItem.coinPriceCents && coinQuantity > 0) {
      cartItems.push({
        item: storeItem,
        paymentMethod: "coins",
        quantity: coinQuantity,
      });
    }

    return cartItems;
  });
}

export function getCartTotalCents(cartItems: CartItem[]): number {
  return cartItems.reduce(
    (totalCents, cartItem) =>
      cartItem.paymentMethod === "real_money"
        ? totalCents + cartItem.item.realMoneyPriceCents * cartItem.quantity
        : totalCents,
    0,
  );
}

export function getCartTotalCoins(cartItems: CartItem[]): number {
  return cartItems.reduce(
    (totalCoins, cartItem) =>
      cartItem.paymentMethod === "coins" && cartItem.item.coinPriceCents
        ? totalCoins + cartItem.item.coinPriceCents * cartItem.quantity
        : totalCoins,
    0,
  );
}

export function getTotalCartQuantity(cartItems: CartItem[]): number {
  return cartItems.reduce(
    (totalQuantity, cartItem) => totalQuantity + cartItem.quantity,
    0,
  );
}

export function formatGameCoins(coins: number): string {
  return numberFormatter.format(coins);
}

export function getCartQuantityKey(
  storeItemId: string,
  paymentMethod: CartPaymentMethod,
): string {
  return `${paymentMethod}:${storeItemId}`;
}

/** `null` for a type that this version of the app does not know. */
export function getStoreItemDescription({
  durationSeconds,
  type,
}: {
  durationSeconds?: number | null;
  type: string;
}): string | null {
  switch (type) {
  case "avatar_item":
    return "Item para o visual do seu jogador.";

  case "transfer_pass":
    return "Inclui 1 passe para trocar de time.";

  case "vip":
    return durationSeconds ? `Inclui 1 VIP com duração de ${formatStoreDuration(durationSeconds)}.` : "Inclui 1 VIP.";

  default:
    return null;
  }
}

/** In the biggest unit that does not hide a part of the duration. */
function formatStoreDuration(durationSeconds: number): string {
  const minutes = Math.floor(durationSeconds / 60);

  if (minutes % (24 * 60) === 0) {
    const days = minutes / (24 * 60);
    return `${days} ${days === 1 ? "dia" : "dias"}`;
  }

  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? "hora" : "horas"}`;
  }

  return `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
}
