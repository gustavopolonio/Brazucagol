import {
  FIRST_PAYMENT_CHECK_DELAY_MS,
  MAX_PAYMENT_CHECK_DELAY_MS,
  MAX_PAYMENT_CHECKS,
  PAYMENT_ORDER_LIFETIME_MS,
} from "@/config/payments";
import { db } from "@/lib/drizzle";
import { describeErrorForLog } from "@/lib/errorLogging";
import { expirePaymentOrders } from "@/repositories/paymentOrdersRepository";
import {
  listPaymentTransactionsToCheck,
  saveUnconfirmedPaymentCheck,
} from "@/repositories/paymentTransactionsRepository";
import { confirmPayment } from "@/services/paymentConfirmation";
import { PaymentError } from "@/services/paymentError";

const MAX_CHECKS_PER_RUN = 50;

/** Checks again the payments that were received but not confirmed, as after a crash or without the provider. */
async function checkReceivedPayments(): Promise<void> {
  const paymentTransactions = await listPaymentTransactionsToCheck({
    db,
    currentDate: new Date(),
    limit: MAX_CHECKS_PER_RUN,
  });

  for (const {
    id: paymentTransactionId,
    paymentOrderId,
    transactionNsu,
    invoiceSlug,
    checksCount: previousChecksCount,
  } of paymentTransactions) {
    try {
      await confirmPayment({ paymentOrderId, transactionNsu, invoiceSlug });
    } catch (error) {
      const checksCount = previousChecksCount + 1;
      // Without an answer nobody knows if the payment is real, so the checks never end
      const isLastCheck =
        checksCount >= MAX_PAYMENT_CHECKS &&
        error instanceof PaymentError &&
        error.code === "payment_not_confirmed";

      console.error(
        `[payment] check failed paymentOrderId=${paymentOrderId} transactionNsu=${transactionNsu} checksCount=${checksCount} isLastCheck=${isLastCheck}: ${describeErrorForLog(error)}`
      );
      await saveUnconfirmedPaymentCheck({
        db,
        paymentTransactionId,
        checksCount,
        nextCheckAt: new Date(
          Date.now() +
            Math.min(FIRST_PAYMENT_CHECK_DELAY_MS * 2 ** checksCount, MAX_PAYMENT_CHECK_DELAY_MS)
        ),
        isLastCheck,
      });
    }
  }
}

export async function runPaymentReconciliationOnce(): Promise<void> {
  await checkReceivedPayments();

  const expiredOrdersCount = await expirePaymentOrders({
    db,
    createdBefore: new Date(Date.now() - PAYMENT_ORDER_LIFETIME_MS),
  });

  if (expiredOrdersCount > 0) {
    console.log(`[payment] expired orders=${expiredOrdersCount}`);
  }
}
