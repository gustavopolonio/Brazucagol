import { FIRST_PAYMENT_CHECK_DELAY_MS, MAX_PAYMENTS_PER_ORDER } from "@/config/payments";
import { type PaymentReviewReason } from "@/db/schema";
import { db } from "@/lib/drizzle";
import {
  getPaymentOrderByIdForUpdate,
  getPaymentOrderByOrderNsu,
} from "@/repositories/paymentOrdersRepository";
import {
  countPaymentTransactionsOfOrder,
  getPaymentTransaction,
  saveReceivedPaymentTransaction,
} from "@/repositories/paymentTransactionsRepository";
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

// They wait for an admin, but nothing is wrong with the message: to send it again changes nothing
const ACCEPTED_REVIEW_REASONS: readonly PaymentReviewReason[] = [
  "duplicate_payment",
  "order_not_open",
];

/**
 * Saves the payment before it is confirmed, so the worker checks it again if this request does not finish. The provider
 * cannot be asked about an order without its two codes.
 */
async function saveReceivedPayment(
  paymentOrderId: string,
  { transaction_nsu: transactionNsu, invoice_slug: invoiceSlug }: InfinitePayWebhookPayload
): Promise<void> {
  await db.transaction(async (transaction) => {
    // Without it, webhooks at the same time could go above the limit
    await getPaymentOrderByIdForUpdate({ db: transaction, paymentOrderId });

    if (await getPaymentTransaction({ db: transaction, paymentOrderId, transactionNsu })) {
      return;
    }

    if (
      (await countPaymentTransactionsOfOrder({ db: transaction, paymentOrderId })) >=
      MAX_PAYMENTS_PER_ORDER
    ) {
      throw new PaymentError("too_many_payments", "The order has too many payments.");
    }

    await saveReceivedPaymentTransaction({
      db: transaction,
      paymentOrderId,
      transactionNsu,
      invoiceSlug,
      nextCheckAt: new Date(Date.now() + FIRST_PAYMENT_CHECK_DELAY_MS),
    });
  });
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

  await saveReceivedPayment(paymentOrder.id, payload);

  const confirmation = await confirmPayment({
    paymentOrderId: paymentOrder.id,
    transactionNsu: payload.transaction_nsu,
    invoiceSlug: payload.invoice_slug,
    reportedAmountCents: payload.amount,
    receiptUrl: payload.receipt_url,
  });

  if (
    confirmation.outcome === "needs_review" &&
    !ACCEPTED_REVIEW_REASONS.includes(confirmation.reviewReason) &&
    !confirmation.isRepeated
  ) {
    throw new PaymentError("payment_refused", "The payment does not match the order.");
  }

  return { success: true, message: null, alreadyProcessed: confirmation.isRepeated };
}
