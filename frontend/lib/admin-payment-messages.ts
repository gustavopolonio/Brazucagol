import { getAdminErrorFeedback, type PaymentAction } from "./admin-messages.ts";
import { ApiError } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

/** The refusals of `backend/src/services/paymentError.ts` that need more than the text of their status, by code. */
export const PAYMENT_REFUSAL_TEXTS: Record<PaymentAction, Record<string, string>> = {
  creditPayment: {
    payment_not_confirmed:
      "A InfinitePay não confirmou este pagamento, então nada foi creditado. Confira os dois códigos na venda.",
    payment_provider_unavailable:
      "A InfinitePay não respondeu, então nada foi creditado. Espere alguns minutos e tente de novo.",
    payment_transaction_not_in_review: "Este pagamento já foi marcado como resolvido, então não pode mais ser creditado.",
  },
  resolvePaymentReview: {
    payment_transaction_not_in_review: "Este pagamento não está mais em análise: ele já foi creditado ou resolvido.",
  },
};

export function getPaymentErrorFeedback(action: PaymentAction, error: unknown): ActionFeedback {
  const code = error instanceof ApiError ? (error.responseBody as Unverified<{ error: string }>)?.error : null;
  const refusalTexts = PAYMENT_REFUSAL_TEXTS[action];

  return typeof code === "string" && Object.hasOwn(refusalTexts, code)
    ? { text: refusalTexts[code], tone: "error" }
    : getAdminErrorFeedback(action, error);
}
