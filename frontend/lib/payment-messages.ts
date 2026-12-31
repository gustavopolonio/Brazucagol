import { ApiError } from "./api-client.ts";
import type { PaymentOrder } from "./payments-api.ts";
import { isSessionRefusal } from "./session-refusal.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

/** The errors of a purchase with real money that the player can understand. The keys are the codes of the server. */
const CHECKOUT_ERROR_TEXTS = new Map([
  ["amount_below_minimum", "O valor desta compra é menor que o mínimo de R$ 1,00."],
  ["checkout_in_progress", "Esta compra já está sendo criada. Espere alguns segundos e tente de novo."],
  ["checkout_unavailable", "A página de pagamento não está disponível agora. Tente de novo em alguns minutos."],
  ["invalid_cart", "Não é possível comprar esta quantidade."],
  ["player_not_found", "Não encontramos o seu jogador."],
  ["store_item_not_for_sale", "Este item não está mais à venda em reais."],
  ["store_item_not_found", "Este item não existe mais."],
  ["too_many_requests", "Muitas compras seguidas. Espere alguns minutos e tente de novo."],
]);

function getErrorCode(error: unknown): string {
  const responseBody = error instanceof ApiError ? (error.responseBody as { error?: unknown } | null | undefined) : null;

  return typeof responseBody?.error === "string" ? responseBody.error : "";
}

export function getCheckoutErrorFeedback(error: unknown): ActionFeedback {
  if (isSessionRefusal(error)) {
    return { text: "Sua sessão terminou. Entre novamente.", tone: "error" };
  }

  return {
    // Nothing is charged before the page of the provider, so the player can just try again.
    text: CHECKOUT_ERROR_TEXTS.get(getErrorCode(error)) ??
      "Não foi possível abrir o pagamento. Nada foi cobrado. Tente novamente.",
    tone: "error",
  };
}

export function getCancelErrorFeedback(error: unknown): ActionFeedback {
  return {
    text: getErrorCode(error) === "payment_order_not_open"
      ? "Esta compra não pode mais ser cancelada."
      : "Não foi possível cancelar a compra. Tente novamente.",
    tone: "error",
  };
}

type PaymentOrderText = { text: string; title: string };

/** `hasReturned` is after the checkout, where the player may already have paid. */
export function getPaymentOrderText(
  { isPaymentInReview, status }: Pick<PaymentOrder, "isPaymentInReview" | "status">,
  { hasReturned, isChecking }: { hasReturned: boolean; isChecking: boolean },
): PaymentOrderText {
  // As when it was paid after it expired: the other texts would ask the player to pay again.
  if (isPaymentInReview && status !== "paid" && status !== "refunded") {
    return {
      text: "A nossa equipe vai conferir o pagamento desta compra. Não pague de novo.",
      title: "Pagamento em análise",
    };
  }

  switch (status) {
  case "pending":
    if (isChecking) {
      return { text: "Isso costuma levar alguns segundos.", title: "Confirmando o seu pagamento..." };
    }

    return hasReturned
      ? {
        text: "Se você já pagou, não pague de novo: os itens chegam ao seu inventário assim que o pagamento for confirmado.",
        title: "Pagamento ainda não confirmado",
      }
      : {
        text: "Se você já pagou, não pague de novo: a confirmação pode levar alguns minutos.",
        title: "Compra aguardando o pagamento",
      };

  case "paid":
    return { text: "Os itens já estão no seu inventário.", title: "Pagamento confirmado!" };

  case "failed":
    return { text: "Nada foi cobrado. Você pode tentar de novo.", title: "A compra não foi concluída" };

  case "cancelled":
    return { text: "Você pode comprar de novo quando quiser.", title: "Compra cancelada" };

  case "expired":
    return { text: "O prazo para pagar terminou. Faça a compra de novo.", title: "Compra expirada" };

  case "refunded":
    return { text: "O pagamento desta compra foi devolvido.", title: "Compra reembolsada" };
  }
}
