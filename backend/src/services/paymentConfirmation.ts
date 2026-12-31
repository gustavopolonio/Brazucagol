import { type CaptureMethod, type PaymentReviewReason } from "@/db/schema";
import { db, type Transaction } from "@/lib/drizzle";
import { insertPlayerItemPurchaseLogWithRealMoney } from "@/repositories/itemPurchaseLogsRepository";
import {
  listPaymentOrderItemsByPaymentOrderId,
  type PaymentOrderItemRow,
} from "@/repositories/paymentOrderItemsRepository";
import {
  getPaymentOrderById,
  getPaymentOrderByIdForUpdate,
  isPaymentUsedByAnotherOrder,
  markPaymentOrderAsPaid,
  type PaymentOrderRow,
} from "@/repositories/paymentOrdersRepository";
import {
  getPaymentTransaction,
  saveConfirmedPaymentTransaction,
} from "@/repositories/paymentTransactionsRepository";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import { unlockAchievement } from "@/services/achievements";
import { checkInfinitePayPayment, type InfinitePayPaymentCheck } from "@/services/infinitePay";
import { createAndDeliverNotificationBestEffort } from "@/services/notification";
import { PaymentError } from "@/services/paymentError";
import { canChangePaymentOrderStatus } from "@/utils/paymentOrderStatus";

type ConfirmedPayment = Extract<InfinitePayPaymentCheck, { isPaid: true }>;

export type PaymentConfirmation =
  | { outcome: "credited"; isRepeated: boolean }
  | { outcome: "needs_review"; reviewReason: PaymentReviewReason; isRepeated: boolean };

interface ConfirmPaymentParams {
  paymentOrderId: string;
  transactionNsu: string;
  invoiceSlug: string;
  /** What the webhook said, when there is one. It can only refuse the payment, never approve it. */
  reportedAmountCents?: number;
  receiptUrl?: string;
}

// The payment that credited an order stays the same after it is refunded.
function isCreditedBy(paymentOrder: PaymentOrderRow, transactionNsu: string): boolean {
  return (
    (paymentOrder.status === "paid" || paymentOrder.status === "refunded") &&
    paymentOrder.transactionNsu === transactionNsu
  );
}

/** What was already decided about this payment, which no other message of the provider can change. */
async function getPreviousConfirmation(
  paymentOrder: PaymentOrderRow,
  transactionNsu: string
): Promise<PaymentConfirmation | null> {
  if (isCreditedBy(paymentOrder, transactionNsu)) {
    return { outcome: "credited", isRepeated: true };
  }

  const paymentTransaction = await getPaymentTransaction({
    db,
    paymentOrderId: paymentOrder.id,
    transactionNsu,
  });

  // One that was not confirmed can still be: the provider may only have been late
  if (!paymentTransaction?.reviewReason || paymentTransaction.reviewReason === "not_confirmed") {
    return null;
  }

  return {
    outcome: "needs_review",
    reviewReason: paymentTransaction.reviewReason,
    isRepeated: true,
  };
}

async function findReviewReason({
  transaction,
  paymentOrder,
  payment,
  transactionNsu,
  invoiceSlug,
  reportedAmountCents = payment.amountCents,
}: Pick<ConfirmPaymentParams, "transactionNsu" | "invoiceSlug" | "reportedAmountCents"> & {
  transaction: Transaction;
  paymentOrder: PaymentOrderRow;
  payment: ConfirmedPayment;
}): Promise<PaymentReviewReason | null> {
  // Anyone can create a link of our account, with the number of an order and any price
  if (
    payment.amountCents !== paymentOrder.amountCents ||
    reportedAmountCents !== paymentOrder.amountCents
  ) {
    return "amount_mismatch";
  }

  // More is expected: the fees of the installments can be paid by the buyer
  if (payment.paidAmountCents < paymentOrder.amountCents) {
    return "paid_below_order_amount";
  }

  if (!canChangePaymentOrderStatus(paymentOrder.status, "paid")) {
    return "duplicate_payment";
  }

  const isUsedByAnotherOrder = await isPaymentUsedByAnotherOrder({
    db: transaction,
    paymentOrderId: paymentOrder.id,
    transactionNsu,
    invoiceSlug,
  });

  return isUsedByAnotherOrder ? "used_by_another_order" : null;
}

// Who receives, what and how much comes only from the order.
async function creditPaymentOrderItems(
  transaction: Transaction,
  paymentOrder: PaymentOrderRow
): Promise<PaymentOrderItemRow[]> {
  const paymentOrderItems = await listPaymentOrderItemsByPaymentOrderId({
    db: transaction,
    paymentOrderId: paymentOrder.id,
  });

  if (paymentOrderItems.length === 0) {
    throw new Error("Payment order items not found.");
  }

  for (const paymentOrderItem of paymentOrderItems) {
    await insertPlayerItemPurchaseLogWithRealMoney({
      db: transaction,
      playerId: paymentOrder.playerId,
      paymentOrderItemId: paymentOrderItem.id,
      itemId: paymentOrderItem.storeItemId,
      unitPrice: paymentOrderItem.unitPriceCents,
      quantity: paymentOrderItem.quantity,
    });

    await upsertPlayerItemQuantityIncrease({
      db: transaction,
      playerId: paymentOrder.playerId,
      itemId: paymentOrderItem.storeItemId,
      quantityToIncrease: paymentOrderItem.quantity,
    });
  }

  return paymentOrderItems;
}

const NOTIFICATION_TYPE_BY_ITEM_TYPE = {
  vip: "vip_received",
  transfer_pass: "transfer_pass_received",
  avatar_item: "system",
} as const;

// Never throws: the items were already credited.
async function notifyCreditedItems(
  playerId: string,
  items: PaymentOrderItemRow[],
  captureMethod: CaptureMethod | null
): Promise<void> {
  await unlockAchievement(playerId, "first_purchase");

  for (const item of items) {
    const type = NOTIFICATION_TYPE_BY_ITEM_TYPE[item.type];

    await createAndDeliverNotificationBestEffort({
      playerId,
      type,
      payload: {
        ...(type === "system" ? { message: "Item received in inventory." } : {}),
        itemId: item.storeItemId,
        quantity: item.quantity,
        reason: "store_purchase_real_money",
        captureMethod,
      },
    });
  }
}

/**
 * The only way to credit an order. It asks the provider if the payment is real, and saves the credit and the
 * status of the order together. It can be called any number of times, also at the same time, for the webhook, the
 * return of the player to the store, the worker and the admin.
 */
export async function confirmPayment({
  paymentOrderId,
  transactionNsu,
  invoiceSlug,
  reportedAmountCents,
  receiptUrl,
}: ConfirmPaymentParams): Promise<PaymentConfirmation> {
  const currentPaymentOrder = await getPaymentOrderById({ db, paymentOrderId });

  if (!currentPaymentOrder) {
    throw new PaymentError("payment_order_not_found", "Payment order not found.");
  }

  const previousConfirmation = await getPreviousConfirmation(currentPaymentOrder, transactionNsu);

  if (previousConfirmation) {
    return previousConfirmation;
  }

  const payment = await checkInfinitePayPayment({
    orderNsu: currentPaymentOrder.orderNsu,
    transactionNsu,
    invoiceSlug,
  });

  if (!payment.isPaid) {
    throw new PaymentError("payment_not_confirmed", "The provider did not confirm the payment.");
  }

  const confirmedAt = new Date();
  const { confirmation, creditedItems } = await db.transaction(
    async (
      transaction
    ): Promise<{ confirmation: PaymentConfirmation; creditedItems: PaymentOrderItemRow[] }> => {
      // Requests at the same time wait here for the first one
      const paymentOrder = await getPaymentOrderByIdForUpdate({ db: transaction, paymentOrderId });

      if (!paymentOrder) {
        throw new PaymentError("payment_order_not_found", "Payment order not found.");
      }

      if (isCreditedBy(paymentOrder, transactionNsu)) {
        return { confirmation: { outcome: "credited", isRepeated: true }, creditedItems: [] };
      }

      const paymentTransaction = {
        db: transaction,
        confirmedAt,
        paymentOrderId,
        transactionNsu,
        invoiceSlug,
        amountCents: payment.amountCents,
        paidAmountCents: payment.paidAmountCents,
        captureMethod: payment.captureMethod,
      };
      const reviewReason = await findReviewReason({
        transaction,
        paymentOrder,
        payment,
        transactionNsu,
        invoiceSlug,
        reportedAmountCents,
      });

      if (reviewReason) {
        await saveConfirmedPaymentTransaction({
          ...paymentTransaction,
          status: "needs_review",
          reviewReason,
        });

        return {
          confirmation: { outcome: "needs_review", reviewReason, isRepeated: false },
          creditedItems: [],
        };
      }

      const paidPaymentOrder = await markPaymentOrderAsPaid({
        db: transaction,
        paymentOrderId,
        invoiceSlug,
        transactionNsu,
        captureMethod: payment.captureMethod,
        paidAmountCents: payment.paidAmountCents,
        receiptUrl: receiptUrl ?? null,
        paidAt: confirmedAt,
      });

      if (!paidPaymentOrder) {
        throw new Error("Unable to mark payment order as paid.");
      }

      await saveConfirmedPaymentTransaction({
        ...paymentTransaction,
        status: "credited",
        reviewReason: null,
      });

      return {
        confirmation: { outcome: "credited", isRepeated: false },
        creditedItems: await creditPaymentOrderItems(transaction, paymentOrder),
      };
    }
  );

  if (confirmation.outcome === "needs_review") {
    console.error(
      `[payment] needs review reason=${confirmation.reviewReason} paymentOrderId=${paymentOrderId} transactionNsu=${transactionNsu}`
    );
  } else if (!confirmation.isRepeated) {
    console.log(`[payment] credited paymentOrderId=${paymentOrderId}`);
    await notifyCreditedItems(currentPaymentOrder.playerId, creditedItems, payment.captureMethod);
  }

  return confirmation;
}
