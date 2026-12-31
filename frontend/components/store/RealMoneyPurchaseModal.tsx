"use client";

import { useState } from "react";

import { QuantityStepper } from "@/components/store/QuantityStepper";
import { realMoneyFormatter } from "@/components/store/store-utils";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import type { RealMoneyStoreItem } from "@/lib/store-api";

/** The same as `backend/src/config/payments.ts`, which refuses more. */
const MAX_QUANTITY = 20;

/** Asks how many before the page of the payment. It is on the screen only while it is open. */
export function RealMoneyPurchaseModal({
  item,
  onCancel,
  onConfirm,
}: Readonly<{
  item: RealMoneyStoreItem;
  onCancel: () => void;
  onConfirm: (quantity: number) => void;
}>) {
  const [quantity, setQuantity] = useState(1);

  return (
    <ConfirmationModal
      confirmLabel="Ir para o pagamento"
      message={`Comprar ${item.name} com Pix ou cartão de crédito?`}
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
          canIncrease={quantity < MAX_QUANTITY}
          decreaseLabel="Diminuir quantidade"
          increaseLabel="Aumentar quantidade"
          onQuantityChange={setQuantity}
          quantity={quantity}
        />
        <p className="text-sm font-black text-[var(--homepage-panel-text-strong)]">
          Total: {realMoneyFormatter.format((item.realMoneyPriceCents * quantity) / 100)}
        </p>
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">
          O pagamento é feito na página da InfinitePay.
        </p>
      </div>
    </ConfirmationModal>
  );
}
