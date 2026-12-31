import assert from "node:assert/strict";
import { test } from "node:test";
import type { PaymentOrderStatus } from "@/db/schema";
import {
  canChangePaymentOrderStatus,
  getPreviousPaymentOrderStatuses,
} from "@/utils/paymentOrderStatus";

const STATUSES: PaymentOrderStatus[] = [
  "pending",
  "checkout_created",
  "paid",
  "failed",
  "cancelled",
  "expired",
  "refunded",
];

test("only these changes of status exist", () => {
  const changes = STATUSES.flatMap((currentStatus) =>
    STATUSES.filter((nextStatus) => canChangePaymentOrderStatus(currentStatus, nextStatus)).map(
      (nextStatus) => `${currentStatus} > ${nextStatus}`
    )
  );

  assert.deepEqual(changes, [
    "pending > checkout_created",
    "pending > paid",
    "pending > failed",
    "pending > cancelled",
    "pending > expired",
    "checkout_created > paid",
    "checkout_created > cancelled",
    "checkout_created > expired",
    "paid > refunded",
    "failed > paid",
    "cancelled > paid",
    "expired > paid",
  ]);
  assert.deepEqual(getPreviousPaymentOrderStatuses("refunded"), ["paid"]);
  assert.deepEqual(getPreviousPaymentOrderStatuses("pending"), []);
});
