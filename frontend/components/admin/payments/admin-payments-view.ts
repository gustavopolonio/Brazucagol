import type { PaymentCodes, PaymentReconciliation, PaymentReview } from "@/lib/admin-payments-api";
import type { ActionFeedback } from "@/lib/transfer-messages";

import { brasiliaTimeLabel, formatBrasiliaDateTime } from "../../../lib/brasiliaTime.ts";
import { realMoneyFormatter } from "../../store/store-utils.ts";

/** The same limit as `providerCodeSchema` in `backend/src/routes/payments.ts`. */
export const MAX_PAYMENT_CODE_LENGTH = 255;

const PAYMENT_CODE_PATTERN = /^[\x21-\x7e]{1,255}$/;

type ReviewReasonText = {
  /** What the admin should do, as in the runbook of `backend/README.md`. */
  guidance: string;
  title: string;
};

const REVIEW_REASON_TEXTS: Record<string, ReviewReasonText> = {
  amount_mismatch: {
    guidance: "O link cobrou outro valor, então pode não ter sido criado pelo jogo. Devolva o dinheiro na InfinitePay.",
    title: "Valor diferente do pedido",
  },
  duplicate_payment: {
    guidance: "Este pedido já tinha sido pago por outro pagamento. Devolva este na InfinitePay.",
    title: "Pagamento em dobro",
  },
  not_confirmed: {
    guidance: "Procure a venda na InfinitePay. Se ela existir, credite com os códigos dela. Se não existir, marque como resolvido.",
    title: "Não confirmado pela InfinitePay",
  },
  order_not_open: {
    guidance:
      "Confira se o preço do pedido ainda vale na loja. Credite por esse preço, ou devolva o dinheiro na InfinitePay. Depois de marcado como resolvido, ele não pode mais ser creditado.",
    title: "Pago depois que o pedido foi fechado",
  },
  paid_below_order_amount: {
    guidance: "O jogador pagou menos que o pedido. Devolva o dinheiro na InfinitePay e desligue o desconto da conta.",
    title: "Pago abaixo do valor do pedido",
  },
  used_by_another_order: {
    guidance: "Este pagamento já creditou outro pedido, o que não deveria acontecer. Confira os dois pedidos.",
    title: "Pagamento já usado em outro pedido",
  },
};

const UNKNOWN_REASON_TEXT: ReviewReasonText = {
  guidance: "Confira a venda na InfinitePay antes de decidir.",
  title: "Motivo desconhecido",
};

const ORDER_STATUS_TEXTS: Record<string, string> = {
  cancelled: "Cancelado",
  checkout_created: "Aguardando o pagamento",
  expired: "Expirado",
  failed: "Falhou",
  paid: "Pago",
  pending: "Aguardando o pagamento",
  refunded: "Reembolsado",
};

export function getReviewReasonText(reviewReason: string | null): ReviewReasonText {
  return reviewReason !== null && Object.hasOwn(REVIEW_REASON_TEXTS, reviewReason)
    ? REVIEW_REASON_TEXTS[reviewReason]
    : UNKNOWN_REASON_TEXT;
}

export function getOrderStatusText(status: string): string {
  return Object.hasOwn(ORDER_STATUS_TEXTS, status) ? ORDER_STATUS_TEXTS[status] : "Situação desconhecida";
}

export function formatCents(cents: number): string {
  return realMoneyFormatter.format(cents / 100);
}

/** What the admin needs to find the sale and to decide, from the most to the least important. */
export function getReviewDetails(review: PaymentReview): { label: string; value: string }[] {
  const { amountCents, createdAt, invoiceSlug, order, paidAmountCents, paymentOrderId, transactionNsu } = review;

  return [
    { label: "Valor do pedido", value: formatCents(order.amountCents) },
    ...(amountCents === null || amountCents === order.amountCents
      ? []
      : [{ label: "Valor cobrado", value: formatCents(amountCents) }]),
    { label: "Valor pago", value: paidAmountCents === null ? "Ainda não confirmado" : formatCents(paidAmountCents) },
    { label: "Recebido em", value: `${formatBrasiliaDateTime(new Date(createdAt))} ${brasiliaTimeLabel}` },
    { label: "Situação do pedido", value: getOrderStatusText(order.status) },
    { label: "transactionNsu", value: transactionNsu },
    { label: "invoiceSlug", value: invoiceSlug },
    { label: "Pedido", value: paymentOrderId },
  ];
}

/** What is wrong with a code that was typed, or `undefined`. */
export function getPaymentCodeError(code: string): string | undefined {
  if (!code.trim()) {
    return "Preencha este código.";
  }

  return PAYMENT_CODE_PATTERN.test(code.trim()) ? undefined : "O código não pode ter espaços nem acentos.";
}

/** The server also answers without an error when it did not credit the payment. */
export function getReconciliationFeedback(
  { player, transactionNsu }: PaymentReview,
  codes: PaymentCodes,
  reconciliation: PaymentReconciliation,
): ActionFeedback {
  if (reconciliation.outcome === "needs_review") {
    const { guidance, title } = getReviewReasonText(reconciliation.reviewReason);

    return { text: `Nada foi creditado. ${title}: ${guidance}`, tone: "error" };
  }

  const creditedText = reconciliation.isRepeated
    ? `Este pagamento já tinha sido creditado para ${player.name}, então nada foi entregue de novo.`
    : `Pagamento creditado: ${player.name} recebeu os itens do pedido.`;

  return {
    text:
      codes.transactionNsu === transactionNsu
        ? `${creditedText} Ele sai da lista sozinho: não use "Resolvido".`
        : `${creditedText} O pagamento da lista tem outro transactionNsu, então ele continua em análise.`,
    tone: "success",
  };
}
