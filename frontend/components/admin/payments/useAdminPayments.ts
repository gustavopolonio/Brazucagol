"use client";

import { mockAdminPaymentsApi } from "@/components/admin/payments/admin-payments-data";
import { getReconciliationFeedback } from "@/components/admin/payments/admin-payments-view";
import { useAdminList } from "@/components/admin/useAdminList";
import { useServerAction } from "@/components/session/useServerAction";
import { getPaymentErrorFeedback } from "@/lib/admin-payment-messages";
import {
  adminPaymentsApi,
  type AdminPaymentsApi,
  type PaymentCodes,
  type PaymentReview,
} from "@/lib/admin-payments-api";
import { SERVER_URL } from "@/lib/server-url";

const paymentsApi: AdminPaymentsApi = SERVER_URL ? adminPaymentsApi : mockAdminPaymentsApi;

/** Runs one action at a time. It only ends when the list was loaded again, which also notices a session that ended. */
export function useAdminPayments() {
  const listState = useAdminList<PaymentReview>(paymentsApi.getReviews, "Não foi possível carregar os pagamentos.");
  const { feedback, run, runningActionId } = useServerAction(listState.refresh);

  return {
    /** `onCredited` is not called when the payment still needs a person. */
    creditPayment: (review: PaymentReview, codes: PaymentCodes, onCredited: () => void): void =>
      run(`creditPayment:${review.id}`, async () => {
        try {
          const reconciliation = await paymentsApi.reconcileOrder(review.paymentOrderId, codes);

          if (reconciliation.outcome === "credited") {
            onCredited();
          }

          return getReconciliationFeedback(review, codes, reconciliation);
        } catch (error) {
          return getPaymentErrorFeedback("creditPayment", error);
        }
      }),
    feedback,
    isBusy: runningActionId !== null,
    listState,
    resolveReview: (review: PaymentReview): void =>
      run(`resolvePaymentReview:${review.id}`, async () => {
        try {
          await paymentsApi.resolveReview(review.id);

          return { text: `Pagamento de ${review.player.name} marcado como resolvido.`, tone: "success" };
        } catch (error) {
          return getPaymentErrorFeedback("resolvePaymentReview", error);
        }
      }),
  };
}
