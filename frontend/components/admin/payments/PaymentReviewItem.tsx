"use client";

import { useState } from "react";

import { getReviewDetails, getReviewReasonText } from "@/components/admin/payments/admin-payments-view";
import { CreditPaymentForm } from "@/components/admin/payments/CreditPaymentForm";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import type { PaymentCodes, PaymentReview } from "@/lib/admin-payments-api";

export function PaymentReviewItem({
  isBusy,
  onCredit,
  onResolve,
  review,
}: Readonly<{
  isBusy: boolean;
  onCredit: (review: PaymentReview, codes: PaymentCodes, onCredited: () => void) => void;
  onResolve: (review: PaymentReview) => void;
  review: PaymentReview;
}>) {
  const [isCrediting, setIsCrediting] = useState(false);
  const [isConfirmingResolution, setIsConfirmingResolution] = useState(false);
  const { player, reviewReason } = review;
  const { guidance, title } = getReviewReasonText(reviewReason);

  function closeForm() {
    setIsCrediting(false);
  }

  return (
    <li className="space-y-3 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.08em] text-[var(--homepage-highlight-label)]">{title}</p>
        <h3 className="mt-1 font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{player.name}</h3>
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">{guidance}</p>
      </div>

      <dl className="grid gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
        {getReviewDetails(review).map(({ label, value }) => (
          <div className="min-w-0" key={label}>
            <dt className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">{label}</dt>
            <dd className="font-semibold wrap-anywhere text-[var(--homepage-panel-text-strong)]">{value}</dd>
          </div>
        ))}
      </dl>

      {isCrediting ? (
        <CreditPaymentForm
          isBusy={isBusy}
          onClose={closeForm}
          onConfirm={(codes) => onCredit(review, codes, closeForm)}
          review={review}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            aria-label={`Creditar o pagamento de ${player.name}`}
            className="rounded-full px-4 py-1.5 text-sm font-black"
            disabled={isBusy}
            onClick={() => setIsCrediting(true)}
            variant="primary"
          >
            Creditar
          </Button>
          <Button
            aria-label={`Marcar o pagamento de ${player.name} como resolvido`}
            className="rounded-full px-4 py-1.5 text-sm font-black"
            disabled={isBusy}
            onClick={() => setIsConfirmingResolution(true)}
            variant="secondary"
          >
            Resolvido
          </Button>
        </div>
      )}

      <ConfirmationModal
        confirmLabel="Marcar como resolvido"
        message={`Marcar o pagamento de ${player.name} como resolvido? Ele sai da lista sem creditar nem devolver nada, e não dá para desfazer por aqui. Não use depois de creditar: o pagamento creditado já sai da lista sozinho.`}
        onCancel={() => setIsConfirmingResolution(false)}
        onConfirm={() => {
          setIsConfirmingResolution(false);
          onResolve(review);
        }}
        open={isConfirmingResolution}
      />
    </li>
  );
}
