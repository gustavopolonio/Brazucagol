import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getCancelErrorFeedback, getCheckoutErrorFeedback } from "./payment-messages.ts";
import { createPaymentsApi } from "./payments-api.ts";

const ORDER_RESPONSE = {
  amountCents: 998,
  checkoutUrl: "https://checkout.test/1",
  createdAt: "2026-12-20T12:00:00.000Z",
  items: [{ name: "Passe", quantity: 2, storeItemId: "pass-id" }],
  paidAt: null,
  paymentOrderId: "order-id",
  status: "pending",
};
const ORDER = {
  amountCents: 998,
  checkoutUrl: "https://checkout.test/1",
  id: "order-id",
  isPaymentInReview: false,
  items: [{ name: "Passe", quantity: 2 }],
  status: "pending",
};

function createTestApi(responseBody: unknown, status = 200) {
  const requests: [string | undefined, string, unknown][] = [];
  const paymentsApi = createPaymentsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push([
        init?.method,
        String(input).replace("http://api.test", ""),
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      ]);
      return status === 204 ? new Response(null, { status }) : Response.json(responseBody, { status });
    },
  }));

  return { paymentsApi, requests };
}

test("creates an order without sending a price, and only accepts an https page of payment", async () => {
  const { paymentsApi, requests } = createTestApi(
    { checkoutUrl: "https://checkout.test/1", orderNsu: "order-id", paymentOrderId: "order-id" },
    201,
  );

  assert.deepEqual(await paymentsApi.createOrder("pass-id", 2), {
    checkoutUrl: "https://checkout.test/1",
    paymentOrderId: "order-id",
  });
  assert.deepEqual(requests, [
    ["POST", "/players/items/purchase/real-money", { items: [{ quantity: 2, storeItemId: "pass-id" }] }],
  ]);

  for (const checkoutUrl of [undefined, null, "", "/loja", "http://checkout.test", "javascript:alert(1)"]) {
    const testApi = createTestApi({ checkoutUrl, paymentOrderId: "order-id" }, 201);
    await assert.rejects(testApi.paymentsApi.createOrder("pass-id", 1), /without the page/);
  }
});

test("reads, confirms and cancels an order", async () => {
  const { paymentsApi, requests } = createTestApi(ORDER_RESPONSE);
  assert.deepEqual(await paymentsApi.getOrder("order-id"), ORDER);
  assert.deepEqual(
    await paymentsApi.confirmPayment({ invoiceSlug: "slug", paymentOrderId: "../order", transactionNsu: "nsu" }),
    ORDER,
  );
  assert.deepEqual(requests, [
    ["GET", "/payments/orders/order-id", undefined],
    ["POST", "/payments/orders/..%2Forder/confirm", { invoiceSlug: "slug", transactionNsu: "nsu" }],
  ]);

  const cancelApi = createTestApi(null, 204);
  await cancelApi.paymentsApi.cancelOrder("order-id");
  assert.deepEqual(cancelApi.requests, [["POST", "/payments/orders/order-id/cancel", undefined]]);

  for (const responseBody of [null, {}, { ...ORDER_RESPONSE, status: "new" }, { ...ORDER_RESPONSE, items: null }]) {
    await assert.rejects(createTestApi(responseBody).paymentsApi.getOrder("order-id"), /cannot be read/);
  }
  const reviewedApi = createTestApi({ ...ORDER_RESPONSE, isPaymentInReview: true });
  assert.equal((await reviewedApi.paymentsApi.getOrder("order-id")).isPaymentInReview, true);

  const unsafeApi = createTestApi({ ...ORDER_RESPONSE, checkoutUrl: "javascript:alert(1)" });
  assert.equal((await unsafeApi.paymentsApi.getOrder("order-id")).checkoutUrl, null);
});

test("explains the errors, and never shows the text of the server", () => {
  const createError = (status: number, error: string | null) =>
    new ApiError({ responseBody: { error, message: "Internal" }, serverMessage: "Internal", status });

  for (const [error, text] of [
    [createError(409, "checkout_in_progress"), /já está sendo criada/],
    [createError(429, "too_many_requests"), /Muitas compras/],
    [createError(502, "checkout_unavailable"), /não está disponível agora/],
    [createError(401, "Unauthorized"), /sessão terminou/],
    [createError(500, "InternalServerError"), /Nada foi cobrado/],
    [new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }), /Nada foi cobrado/],
    [new TypeError("unexpected"), /Nada foi cobrado/],
  ] as const) {
    assert.match(getCheckoutErrorFeedback(error).text, text);
  }

  assert.match(getCancelErrorFeedback(createError(409, "payment_order_not_open")).text, /não pode mais/);
  assert.match(getCancelErrorFeedback(createError(500, null)).text, /Tente novamente/);
});
