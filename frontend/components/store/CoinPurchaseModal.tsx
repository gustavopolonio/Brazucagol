"use client";

import { useState } from "react";

import { QuantityStepper } from "@/components/store/QuantityStepper";
import { formatCoinsText, getAffordableQuantity } from "@/components/store/store-view";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import type { CoinStoreItem } from "@/lib/store-api";

/** Asks how many before a purchase with coins. It is on the screen only while it is open. */
export function CoinPurchaseModal({
  coins,
  item,
  onCancel,
  onConfirm,
}: Readonly<{
  coins: number;
  item: CoinStoreItem;
  onCancel: () => void;
  onConfirm: (quantity: number) => void;
}>) {
  const [quantity, setQuantity] = useState(1);
  const totalPrice = item.coinPrice * quantity;

  return (
    <ConfirmationModal
      confirmLabel="Comprar"
      message={`Tem certeza que deseja comprar ${item.name}?`}
      onCancel={onCancel}
      onConfirm={() => onConfirm(quantity)}
      open
    >
      <div className="space-y-3 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-[linear-gradient(180deg,var(--homepage-highlight-start)_0%,var(--homepage-highlight-end)_100%)] p-4">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-[var(--homepage-panel-text-muted)]">
          Quantidade
        </p>
        <QuantityStepper
          canDecrease={quantity > 1}
          canIncrease={quantity < getAffordableQuantity(item, coins)}
          decreaseLabel="Diminuir quantidade"
          increaseLabel="Aumentar quantidade"
          onQuantityChange={setQuantity}
          quantity={quantity}
        />
        <p className="text-sm font-black text-[var(--homepage-panel-text-strong)]">
          Total: {formatCoinsText(totalPrice)}
        </p>
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">
          Você tem {formatCoinsText(coins)}.
        </p>
      </div>
    </ConfirmationModal>
  );
}
