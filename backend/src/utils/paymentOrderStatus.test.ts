import assert from "node:assert/strict";
import { test } from "node:test";
import { PAYMENT_ORDER_LIFETIME_MS } from "@/config/payments";
import type { PaymentOrderStatus } from "@/db/schema";
import {
  canChangePaymentOrderStatus,
  getCurrentPaymentOrderStatus,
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

function listChanges(options?: { isApprovedByAdmin: boolean }) {
  return STATUSES.flatMap((currentStatus) =>
    STATUSES.filter((nextStatus) =>
      canChangePaymentOrderStatus(currentStatus, nextStatus, options)
    ).map((nextStatus) => `${currentStatus} > ${nextStatus}`)
  );
}

test("only these changes of status exist", () => {
  const changes = listChanges();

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
  ]);
  assert.deepEqual(listChanges({ isApprovedByAdmin: false }), changes);
  assert.deepEqual(getPreviousPaymentOrderStatuses("refunded"), ["paid"]);
  assert.deepEqual(getPreviousPaymentOrderStatuses("pending"), []);
  assert.deepEqual(getPreviousPaymentOrderStatuses("paid"), ["pending", "checkout_created"]);
});

test("only an admin can credit an order that is not open, and nothing else", () => {
  const automaticChanges = listChanges();

  assert.deepEqual(
    listChanges({ isApprovedByAdmin: true }).filter((change) => !automaticChanges.includes(change)),
    ["failed > paid", "cancelled > paid", "expired > paid"]
  );
});

test("an open order is expired after its lifetime, even if that was not saved yet", () => {
  const createdAt = new Date("2026-03-10T15:30:00.000Z");
  const lastOpenDate = new Date(createdAt.getTime() + PAYMENT_ORDER_LIFETIME_MS);
  const firstExpiredDate = new Date(lastOpenDate.getTime() + 1);

  for (const status of STATUSES) {
    const isOpen = status === "pending" || status === "checkout_created";
    assert.equal(getCurrentPaymentOrderStatus({ status, createdAt }, lastOpenDate), status);
    assert.equal(
      getCurrentPaymentOrderStatus({ status, createdAt }, firstExpiredDate),
      isOpen ? "expired" : status
    );
  }
});
