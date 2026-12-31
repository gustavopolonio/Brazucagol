"use client";

import { useState } from "react";
import { Coins, CreditCard } from "lucide-react";

import { QuantityStepper } from "@/components/store/QuantityStepper";
import type { StoreItem } from "@/components/store/store-data";
import { StoreItemFrame } from "@/components/store/StoreItemFrame";
import {
  type CartPaymentMethod,
  formatGameCoins,
  getCartQuantityKey,
  realMoneyFormatter,
  type CartQuantities,
} from "@/components/store/store-utils";
import { RadioPill } from "@/components/ui/RadioPill";

/** One item of the mock data, which goes to the cart. */
export function StoreItemCard({
  cartQuantities,
  onCartQuantityChange,
  storeItem,
}: Readonly<{
  cartQuantities: CartQuantities;
  onCartQuantityChange: (storeItemId: string, nextQuantity: number) => void;
  storeItem: StoreItem;
}>) {
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<CartPaymentMethod>("real_money");
  const selectedCartKey = getCartQuantityKey(storeItem.id, selectedPaymentMethod);
  const selectedCartQuantity = cartQuantities[selectedCartKey] ?? 0;

  return (
    <StoreItemFrame storeItem={storeItem}>
      <div className="flex items-center justify-between gap-2">
        <RadioPill
          checked={selectedPaymentMethod === "real_money"}
          className="text-[var(--homepage-highlight-label)]"
          name={`payment-method-${storeItem.id}`}
          onChange={() => setSelectedPaymentMethod("real_money")}
        >
          <CreditCard className="h-4 w-4" />
          <span>{realMoneyFormatter.format(storeItem.realMoneyPriceCents / 100)}</span>
        </RadioPill>
        {storeItem.coinPriceCents ? (
          <>
            <span className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
          ou
            </span>
            <RadioPill
              checked={selectedPaymentMethod === "coins"}
              className="text-[var(--homepage-stat-highlight)]"
              name={`payment-method-${storeItem.id}`}
              onChange={() => setSelectedPaymentMethod("coins")}
            >
              <Coins className="h-4 w-4" />
              <span>{formatGameCoins(storeItem.coinPriceCents)}</span>
            </RadioPill>
          </>
        ) : null}
      </div>

      <QuantityStepper
        canDecrease={selectedCartQuantity > 0}
        canIncrease
        decreaseLabel={`Remover ${storeItem.name} do carrinho`}
        increaseLabel={`Adicionar ${storeItem.name} ao carrinho`}
        onQuantityChange={(nextQuantity) => onCartQuantityChange(selectedCartKey, nextQuantity)}
        quantity={selectedCartQuantity}
      />
    </StoreItemFrame>
  );
}
