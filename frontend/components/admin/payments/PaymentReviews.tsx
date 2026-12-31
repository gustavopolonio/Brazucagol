"use client";

import { AdminSection } from "@/components/admin/AdminSection";
import { PaymentReviewItem } from "@/components/admin/payments/PaymentReviewItem";
import { useAdminPayments } from "@/components/admin/payments/useAdminPayments";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";

export function PaymentReviews() {
  const {
    creditPayment,
    feedback,
    isBusy,
    listState: { hasMore, isLoadingMore, isOutdated, list, refresh, reload, showMore },
    resolveReview,
  } = useAdminPayments();

  return (
    <AdminSection title="Pagamentos em análise">
      <div className="space-y-4">
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">
          Nenhum destes pagamentos foi creditado. &quot;Creditar&quot; entrega os itens do pedido, se a InfinitePay
          confirmar o pagamento, e já tira ele da lista. &quot;Resolvido&quot; só tira da lista: use depois de resolver
          o caso de outra forma, como devolver o dinheiro na InfinitePay, e nunca depois de creditar.
        </p>

        {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

        <ServerListContent emptyMessage="Nenhum pagamento em análise." list={list} onReload={reload}>
          {(reviews) => (
            <ul className="space-y-3">
              {reviews.map((review) => (
                <PaymentReviewItem
                  isBusy={isBusy}
                  key={review.id}
                  onCredit={creditPayment}
                  onResolve={resolveReview}
                  review={review}
                />
              ))}
            </ul>
          )}
        </ServerListContent>

        {isOutdated ? (
          <ServerFailure message="Não foi possível atualizar os pagamentos." onReload={() => void refresh()} />
        ) : hasMore ? (
          <div className="flex justify-center">
            <Button
              className="rounded-full px-6 py-3 text-sm font-black"
              disabled={isBusy || isLoadingMore}
              onClick={showMore}
              variant="secondary"
            >
              {isLoadingMore ? "Carregando..." : "Ver mais pagamentos"}
            </Button>
          </div>
        ) : null}
      </div>
    </AdminSection>
  );
}
