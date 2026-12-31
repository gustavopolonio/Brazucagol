import { FIRST_PAYMENT_CHECK_DELAY_MS } from "@/config/payments";
import { db } from "@/lib/drizzle";
import { getPaymentOrderByOrderNsu } from "@/repositories/paymentOrdersRepository";
import { saveReceivedPaymentTransaction } from "@/repositories/paymentTransactionsRepository";
import { confirmPayment } from "@/services/paymentConfirmation";
import { PaymentError } from "@/services/paymentError";
import { isPaymentWebhookTokenValid } from "@/services/paymentWebhookToken";

export interface InfinitePayWebhookPayload {
  invoice_slug: string;
  amount: number;
  transaction_nsu: string;
  order_nsu: string;
  receipt_url?: string;
}

interface ConfirmInfinitePayWebhookPaymentParams {
  token: string;
  payload: InfinitePayWebhookPayload;
}

interface ConfirmInfinitePayWebhookResult {
  success: true;
  message: null;
  alreadyProcessed: boolean;
}

/**
 * Throws when the provider has to send the webhook again, or when the payment is refused. A webhook that was
 * already processed never throws, so the provider stops sending it.
 */
export async function confirmInfinitePayWebhookPayment({
  token,
  payload,
}: ConfirmInfinitePayWebhookPaymentParams): Promise<ConfirmInfinitePayWebhookResult> {
  if (!isPaymentWebhookTokenValid(payload.order_nsu, token)) {
    throw new PaymentError("invalid_webhook_token", "Unauthorized");
  }

  const paymentOrder = await getPaymentOrderByOrderNsu({ db, orderNsu: payload.order_nsu });

  if (!paymentOrder) {
    throw new PaymentError("payment_order_not_found", "Payment order not found.");
  }

  // Saved before anything can fail: the worker checks it again if this request does not finish. The provider
  // cannot be asked about an order without these two codes.
  await saveReceivedPaymentTransaction({
    db,
    paymentOrderId: paymentOrder.id,
    transactionNsu: payload.transaction_nsu,
    invoiceSlug: payload.invoice_slug,
    nextCheckAt: new Date(Date.now() + FIRST_PAYMENT_CHECK_DELAY_MS),
  });

  const confirmation = await confirmPayment({
    paymentOrderId: paymentOrder.id,
    transactionNsu: payload.transaction_nsu,
    invoiceSlug: payload.invoice_slug,
    reportedAmountCents: payload.amount,
    receiptUrl: payload.receipt_url,
  });

  // A second payment of a paid order was processed: it waits for an admin, and nothing is wrong with the message
  if (
    confirmation.outcome === "needs_review" &&
    confirmation.reviewReason !== "duplicate_payment" &&
    !confirmation.isRepeated
  ) {
    throw new PaymentError("payment_refused", "The payment does not match the order.");
  }

  return { success: true, message: null, alreadyProcessed: confirmation.isRepeated };
}
