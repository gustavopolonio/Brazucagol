import { PAYMENT_ORDER_LIFETIME_MS } from "@/config/payments";
import { type PaymentOrder, type PaymentOrderStatus } from "@/db/schema";

/** Every change of status that happens by itself or is asked by the player. */
const NEXT_STATUSES: Record<PaymentOrderStatus, readonly PaymentOrderStatus[]> = {
  pending: ["checkout_created", "paid", "failed", "cancelled", "expired"],
  checkout_created: ["paid", "cancelled", "expired"],
  failed: [],
  cancelled: [],
  expired: [],
  paid: ["refunded"],
  refunded: [],
};

/**
 * A link of the provider cannot be closed, so an order can be paid after it failed, expired or was cancelled, when its
 * items may have another price or not be on sale. Only an admin decides to credit it.
 */
const STATUSES_CREDITED_ONLY_BY_ADMIN: readonly PaymentOrderStatus[] = [
  "failed",
  "cancelled",
  "expired",
];

interface PaymentOrderStatusOptions {
  isApprovedByAdmin?: boolean;
}

export function canChangePaymentOrderStatus(
  currentStatus: PaymentOrderStatus,
  nextStatus: PaymentOrderStatus,
  { isApprovedByAdmin = false }: PaymentOrderStatusOptions = {}
): boolean {
  return (
    NEXT_STATUSES[currentStatus].includes(nextStatus) ||
    (isApprovedByAdmin &&
      nextStatus === "paid" &&
      STATUSES_CREDITED_ONLY_BY_ADMIN.includes(currentStatus))
  );
}

/** The statuses that an order can have before `nextStatus`. */
export function getPreviousPaymentOrderStatuses(
  nextStatus: PaymentOrderStatus,
  options?: PaymentOrderStatusOptions
): PaymentOrderStatus[] {
  return (Object.keys(NEXT_STATUSES) as PaymentOrderStatus[]).filter((currentStatus) =>
    canChangePaymentOrderStatus(currentStatus, nextStatus, options)
  );
}

/** The status at this moment: the worker may not have saved yet that the order expired. */
export function getCurrentPaymentOrderStatus(
  { status, createdAt }: Pick<PaymentOrder, "status" | "createdAt">,
  currentDate: Date
): PaymentOrderStatus {
  const isPastLifetime = currentDate.getTime() - createdAt.getTime() > PAYMENT_ORDER_LIFETIME_MS;

  return isPastLifetime && canChangePaymentOrderStatus(status, "expired") ? "expired" : status;
}
