"use client";

import { useState, type FormEvent } from "react";

import { AdminField } from "@/components/admin/AdminField";
import {
  formatCents,
  getPaymentCodeError,
  MAX_PAYMENT_CODE_LENGTH,
} from "@/components/admin/payments/admin-payments-view";
import { SeasonFormActions } from "@/components/admin/seasons/SeasonFormActions";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Input } from "@/components/ui/Input";
import type { PaymentCodes, PaymentReview } from "@/lib/admin-payments-api";

const CODE_FIELDS: { hint: string; name: keyof PaymentCodes }[] = [
  { hint: "O código da transação, na venda da InfinitePay ou no comprovante do jogador.", name: "transactionNsu" },
  { hint: "O código da cobrança (slug), na mesma venda.", name: "invoiceSlug" },
];

/** Starts with the codes that the provider sent, which are the right ones unless the admin found another sale. */
export function CreditPaymentForm({
  isBusy,
  onClose,
  onConfirm,
  review: { invoiceSlug, order, player, transactionNsu },
}: Readonly<{
  isBusy: boolean;
  onClose: () => void;
  onConfirm: (codes: PaymentCodes) => void;
  review: PaymentReview;
}>) {
  const [codes, setCodes] = useState<PaymentCodes>({ invoiceSlug, transactionNsu });
  const [hasTriedToSubmit, setHasTriedToSubmit] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHasTriedToSubmit(true);

    if (CODE_FIELDS.every(({ name }) => !getPaymentCodeError(codes[name]))) {
      setIsConfirming(true);
    }
  }

  return (
    <form
      className="space-y-4 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-[var(--homepage-panel-surface-subtle)] p-3"
      noValidate
      onSubmit={handleSubmit}
    >
      {CODE_FIELDS.map(({ hint, name }) => (
        <AdminField
          error={hasTriedToSubmit ? getPaymentCodeError(codes[name]) : undefined}
          hint={hint}
          key={name}
          label={name}
        >
          {(inputProps) => (
            <Input
              {...inputProps}
              autoComplete="off"
              disabled={isBusy}
              maxLength={MAX_PAYMENT_CODE_LENGTH}
              onChange={(event) => setCodes({ ...codes, [name]: event.target.value })}
              required
              spellCheck={false}
              type="text"
              value={codes[name]}
            />
          )}
        </AdminField>
      ))}
      <SeasonFormActions isBusy={isBusy} onCancel={onClose} submitLabel="Creditar" />

      <ConfirmationModal
        confirmLabel="Creditar pagamento"
        message={`Creditar o pedido de ${formatCents(order.amountCents)} de ${player.name}? Se a InfinitePay confirmar o pagamento, o jogador recebe os itens na hora, e não dá para desfazer por aqui.`}
        onCancel={() => setIsConfirming(false)}
        onConfirm={() => {
          setIsConfirming(false);
          onConfirm({ invoiceSlug: codes.invoiceSlug.trim(), transactionNsu: codes.transactionNsu.trim() });
        }}
        open={isConfirming}
      />
    </form>
  );
}
