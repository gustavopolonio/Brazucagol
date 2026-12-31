import { type PaymentOrderStatus } from "@/db/schema";
import { db } from "@/lib/drizzle";
import { listPaymentOrderItemsByPaymentOrderId } from "@/repositories/paymentOrderItemsRepository";
import {
  closePaymentOrder,
  countPaymentOrdersForAdmin,
  getPaymentOrderById,
  listPaymentOrdersForAdmin,
  markPaymentOrderAsRefunded,
  type PaymentOrderRow,
} from "@/repositories/paymentOrdersRepository";
import {
  countPaymentReviews,
  hasPaymentInReview,
  listPaymentReviews,
  paymentTransactionExists,
  resolvePaymentReview,
} from "@/repositories/paymentTransactionsRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { confirmPayment, type PaymentConfirmation } from "@/services/paymentConfirmation";
import { PaymentError } from "@/services/paymentError";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";
import { getCurrentPaymentOrderStatus } from "@/utils/paymentOrderStatus";

interface LoggedPlayerPaymentOrderParams {
  userId: string;
  paymentOrderId: string;
}

// The order of another player is answered as one that does not exist
async function getOwnPaymentOrder({
  userId,
  paymentOrderId,
}: LoggedPlayerPaymentOrderParams): Promise<PaymentOrderRow> {
  const [player, paymentOrder] = await Promise.all([
    getPlayerIdByUserId({ db, userId }),
    getPaymentOrderById({ db, paymentOrderId }),
  ]);

  if (!player || !paymentOrder || paymentOrder.playerId !== player.id) {
    throw new PaymentError("payment_order_not_found", "Payment order not found.");
  }

  return paymentOrder;
}

export async function getLoggedPlayerPaymentOrder(params: LoggedPlayerPaymentOrderParams) {
  const paymentOrder = await getOwnPaymentOrder(params);
  const [items, isPaymentInReview] = await Promise.all([
    listPaymentOrderItemsByPaymentOrderId({ db, paymentOrderId: paymentOrder.id }),
    hasPaymentInReview({ db, paymentOrderId: paymentOrder.id }),
  ]);
  const status = getCurrentPaymentOrderStatus(paymentOrder, new Date());

  return {
    paymentOrderId: paymentOrder.id,
    // The player does not need to know if the checkout was already created
    status: status === "checkout_created" ? "pending" : status,
    // The player paid, or says so, and an admin has to look at it: the order must not be paid again
    isPaymentInReview,
    amountCents: paymentOrder.amountCents,
    checkoutUrl: status === "checkout_created" ? paymentOrder.checkoutUrl : null,
    items: items.map(({ storeItemId, name, quantity }) => ({ storeItemId, name, quantity })),
    createdAt: paymentOrder.createdAt,
    paidAt: paymentOrder.paidAt,
  };
}

interface ConfirmLoggedPlayerPaymentParams extends LoggedPlayerPaymentOrderParams {
  transactionNsu: string;
  invoiceSlug: string;
}

/** For the return from the checkout, which can come before the webhook. The provider is asked, not the player. */
export async function confirmLoggedPlayerPayment({
  userId,
  paymentOrderId,
  transactionNsu,
  invoiceSlug,
}: ConfirmLoggedPlayerPaymentParams) {
  await getOwnPaymentOrder({ userId, paymentOrderId });
  await confirmPayment({ paymentOrderId, transactionNsu, invoiceSlug });

  return getLoggedPlayerPaymentOrder({ userId, paymentOrderId });
}

export async function cancelLoggedPlayerPaymentOrder(
  params: LoggedPlayerPaymentOrderParams
): Promise<void> {
  const { id, status } = await getOwnPaymentOrder(params);

  if (status === "cancelled") {
    return;
  }

  if (!(await closePaymentOrder({ db, paymentOrderId: id, status: "cancelled" }))) {
    throw new PaymentError("payment_order_not_open", "The purchase is not open anymore.");
  }
}

interface PaymentOrdersPageParams extends Pagination {
  playerId?: string;
  status?: PaymentOrderStatus;
}

export async function getPaymentOrdersPage({ page, limit, ...filter }: PaymentOrdersPageParams) {
  const [orders, total] = await Promise.all([
    listPaymentOrdersForAdmin({
      db,
      ...filter,
      limit,
      offset: getPaginationOffset({ page, limit }),
    }),
    countPaymentOrdersForAdmin({ db, ...filter }),
  ]);

  return { orders, page, limit, total };
}

export async function getPaymentReviewsPage({ page, limit }: Pagination) {
  const [reviews, total] = await Promise.all([
    listPaymentReviews({ db, limit, offset: getPaginationOffset({ page, limit }) }),
    countPaymentReviews({ db }),
  ]);

  return { reviews, page, limit, total };
}

interface AdminPaymentOrderParams {
  adminUserId: string;
  paymentOrderId: string;
}

/**
 * Only records a refund that was already made in the account of the provider, which has no API for it. The player keeps
 * the items: they may have been used, and what to do about it is decided by a person.
 */
export async function recordPaymentOrderRefund({
  adminUserId,
  paymentOrderId,
}: AdminPaymentOrderParams): Promise<void> {
  const refundedPaymentOrder = await markPaymentOrderAsRefunded({
    db,
    paymentOrderId,
    refundedAt: new Date(),
  });

  if (refundedPaymentOrder) {
    console.log(
      `[payment] refund recorded paymentOrderId=${paymentOrderId} adminUserId=${adminUserId}`
    );
    return;
  }

  const paymentOrder = await getPaymentOrderById({ db, paymentOrderId });

  if (!paymentOrder) {
    throw new PaymentError("payment_order_not_found", "Payment order not found.");
  }

  if (paymentOrder.status !== "refunded") {
    throw new PaymentError("payment_order_not_paid", "Only a paid order can be refunded.");
  }
}

interface ReconcilePaymentOrderParams extends AdminPaymentOrderParams {
  transactionNsu: string;
  invoiceSlug: string;
}

/**
 * For a payment whose webhook was lost, or that arrived when the order was not open anymore. The admin says where to look
 * and accepts the price of the order, but the provider must confirm the payment.
 */
export async function reconcilePaymentOrder({
  adminUserId,
  ...payment
}: ReconcilePaymentOrderParams): Promise<PaymentConfirmation> {
  const confirmation = await confirmPayment({ ...payment, adminUserId });
  console.log(
    `[payment] reconciled paymentOrderId=${payment.paymentOrderId} outcome=${confirmation.outcome} adminUserId=${adminUserId}`
  );

  return confirmation;
}

interface ResolvePaymentReviewParams {
  adminUserId: string;
  paymentTransactionId: string;
}

export async function resolvePaymentTransactionReview({
  adminUserId,
  paymentTransactionId,
}: ResolvePaymentReviewParams): Promise<void> {
  if (await resolvePaymentReview({ db, paymentTransactionId, reviewedBy: adminUserId })) {
    console.log(
      `[payment] review resolved paymentTransactionId=${paymentTransactionId} adminUserId=${adminUserId}`
    );
    return;
  }

  throw (await paymentTransactionExists({ db, paymentTransactionId }))
    ? new PaymentError(
        "payment_transaction_not_in_review",
        "The payment is not waiting for a review."
      )
    : new PaymentError("payment_transaction_not_found", "Payment not found.");
}
