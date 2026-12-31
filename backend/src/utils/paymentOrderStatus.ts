import { type PaymentOrderStatus } from "@/db/schema";

/**
 * Every change of status that exists. A link of the provider cannot be closed, so a payment can arrive after
 * the order failed, expired or was cancelled: the player paid, so the order becomes paid.
 */
const NEXT_STATUSES: Record<PaymentOrderStatus, readonly PaymentOrderStatus[]> = {
  pending: ["checkout_created", "paid", "failed", "cancelled", "expired"],
  checkout_created: ["paid", "cancelled", "expired"],
  failed: ["paid"],
  cancelled: ["paid"],
  expired: ["paid"],
  paid: ["refunded"],
  refunded: [],
};

export function canChangePaymentOrderStatus(
  currentStatus: PaymentOrderStatus,
  nextStatus: PaymentOrderStatus
): boolean {
  return NEXT_STATUSES[currentStatus].includes(nextStatus);
}

/** The statuses that an order can have before `nextStatus`. */
export function getPreviousPaymentOrderStatuses(
  nextStatus: PaymentOrderStatus
): PaymentOrderStatus[] {
  return (Object.keys(NEXT_STATUSES) as PaymentOrderStatus[]).filter((currentStatus) =>
    canChangePaymentOrderStatus(currentStatus, nextStatus)
  );
}
