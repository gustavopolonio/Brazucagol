import assert from "node:assert/strict";
import { test } from "node:test";

import { createAdminPaymentsApi } from "./admin-payments-api.ts";
import { ApiError, createApiClient } from "./api-client.ts";

const REVIEW = {
  amountCents: 1990,
  createdAt: "2026-12-28T22:41:00.000Z",
  id: "review-id",
  invoiceSlug: "slug",
  order: { amountCents: 1990, status: "expired" },
  paidAmountCents: 1990,
  paymentOrderId: "order-id",
  player: { id: "player-id", name: "Canhotinha10" },
  reviewReason: "order_not_open",
  transactionNsu: "transaction",
};
const CODES = { invoiceSlug: "slug", transactionNsu: "transaction" };

function createTestApi(responseBody?: unknown, status = 200) {
  const requests: string[] = [];
  const adminPaymentsApi = createAdminPaymentsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push(`${init?.method} ${String(input).replace("http://api.test", "")} ${init?.body ?? ""}`.trim());

      return responseBody === undefined ? new Response(null, { status: 204 }) : Response.json(responseBody, { status });
    },
  }));

  return { adminPaymentsApi, requests };
}

test("reads the payments, also the ones without an amount or with a new reason", async () => {
  const unconfirmedReview = { ...REVIEW, amountCents: null, paidAmountCents: null, reviewReason: "not_confirmed" };
  const newReasonReview = { ...REVIEW, reviewReason: "new_reason" };
  const { adminPaymentsApi, requests } = createTestApi({
    limit: 20,
    page: 1,
    reviews: [
      REVIEW,
      unconfirmedReview,
      newReasonReview,
      { ...REVIEW, player: null },
      { ...REVIEW, order: { amountCents: "1990", status: "expired" } },
      null,
    ],
    total: 30,
  });

  assert.deepEqual(await adminPaymentsApi.getReviews(20), {
    hasMore: true,
    items: [REVIEW, unconfirmedReview, newReasonReview],
  });
  // The server refuses any other field in the query.
  assert.deepEqual(requests, ["GET /admin/payments/reviews?limit=20&page=1"]);
});

test("a credit sends the codes and confirm to the order", async () => {
  const { adminPaymentsApi, requests } = createTestApi({ isRepeated: false, outcome: "credited" });

  assert.deepEqual(await adminPaymentsApi.reconcileOrder("../order", CODES), { isRepeated: false, outcome: "credited" });
  assert.deepEqual(requests, [
    'POST /admin/payments/orders/..%2Forder/reconcile {"confirm":true,"invoiceSlug":"slug","transactionNsu":"transaction"}',
  ]);
});

test("tells apart a payment that still needs a person, and an answer that cannot be read", async () => {
  const { adminPaymentsApi } = createTestApi({ isRepeated: true, outcome: "needs_review", reviewReason: "duplicate_payment" });
  assert.deepEqual(await adminPaymentsApi.reconcileOrder("order-id", CODES), {
    outcome: "needs_review",
    reviewReason: "duplicate_payment",
  });

  for (const responseBody of [undefined, null, {}, { outcome: "other" }]) {
    await assert.rejects(createTestApi(responseBody).adminPaymentsApi.reconcileOrder("order-id", CODES));
  }
});

test("a resolution sends confirm to the payment, and not to the order", async () => {
  const { adminPaymentsApi, requests } = createTestApi();

  await adminPaymentsApi.resolveReview("review-id");
  assert.deepEqual(requests, ['POST /admin/payments/reviews/review-id/resolve {"confirm":true}']);
});

test("a list that cannot be read is a failure, and the refusal of the API is kept", async () => {
  await assert.rejects(createTestApi({}).adminPaymentsApi.getReviews(20));

  const { adminPaymentsApi } = createTestApi({ error: "payment_not_confirmed", message: "Internal detail" }, 400);
  await assert.rejects(
    adminPaymentsApi.reconcileOrder("order-id", CODES),
    (error) => error instanceof ApiError && error.status === 400,
  );
});
