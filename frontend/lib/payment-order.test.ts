import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError } from "./api-client.ts";
import {
  findWatchedPayment,
  readPaymentReturn,
  rememberPayment,
  removePaymentReturn,
  watchPaymentOrder,
  type PaymentOrderState,
} from "./payment-order.ts";
import type { PaymentOrder } from "./payments-api.ts";

const RETURN_URL = "https://app.test/loja?tab=vip&receipt_url=https%3A%2F%2Freceipt.test&order_nsu=order-id" +
  "&slug=slug&capture_method=pix&transaction_nsu=nsu#top";
const PAYMENT_RETURN = { invoiceSlug: "slug", paymentOrderId: "order-id", transactionNsu: "nsu" };
const RETURNED_PAYMENT = { paymentOrderId: "order-id", paymentReturn: PAYMENT_RETURN };
const PENDING_ORDER: PaymentOrder = {
  amountCents: 499,
  checkoutUrl: "https://checkout.test/1",
  id: "order-id",
  isPaymentInReview: false,
  items: [],
  status: "pending",
};
const PAID_ORDER: PaymentOrder = { ...PENDING_ORDER, checkoutUrl: null, status: "paid" };

function createStorage() {
  const values = new Map<string, string>();

  return {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => void values.delete(key),
    setItem: (key: string, value: string) => void values.set(key, value),
    values,
  };
}

/** Each answer is an order or an error. The last one is repeated. */
async function watch(
  answers: (Error | PaymentOrder)[],
  { confirmation, isReturn = true }: { confirmation?: Error | PaymentOrder; isReturn?: boolean } = {},
) {
  const states: PaymentOrderState[] = [];
  const calls = { confirm: 0, get: 0 };
  const answer = async (value: Error | PaymentOrder) => {
    if (value instanceof Error) {
      throw value;
    }

    return value;
  };
  await watchPaymentOrder({
    api: {
      confirmPayment: () => {
        calls.confirm += 1;
        return answer(confirmation ?? new Error("not confirmed"));
      },
      getOrder: () => {
        calls.get += 1;
        return answer(answers[Math.min(calls.get, answers.length) - 1]);
      },
    },
    onChange: (state) => states.push(state),
    signal: new AbortController().signal,
    wait: async () => {},
    watchedPayment: isReturn ? RETURNED_PAYMENT : { paymentOrderId: "order-id", paymentReturn: null },
  });

  return { calls, states };
}

test("reads what the checkout adds to the address, and takes it out", () => {
  assert.deepEqual(readPaymentReturn(RETURN_URL), PAYMENT_RETURN);
  assert.equal(removePaymentReturn(RETURN_URL), "https://app.test/loja?tab=vip#top");
  assert.equal(readPaymentReturn("https://app.test/loja?order_nsu=order-id"), null);
});

test("remembers the purchase after the address is clean, and ignores a storage that it cannot read", () => {
  const storage = createStorage();
  const find = (url = "https://app.test/loja") => findWatchedPayment(url, () => storage);

  assert.equal(find(), null);
  rememberPayment(RETURNED_PAYMENT, () => storage);
  assert.deepEqual(find(), RETURNED_PAYMENT);
  rememberPayment({ paymentOrderId: "other-id", paymentReturn: null }, () => storage);
  assert.deepEqual(find(), { paymentOrderId: "other-id", paymentReturn: null });
  assert.deepEqual(find(RETURN_URL), RETURNED_PAYMENT);

  const [storageKey] = storage.values.keys();
  for (const value of ["{", "null", "1", "{\"paymentOrderId\":1}"]) {
    storage.values.set(storageKey, value);
    assert.equal(find(), null);
  }

  rememberPayment(null, () => storage);
  assert.equal(storage.values.size, 0);
  const blockedStorage = () => {
    throw new Error("blocked");
  };
  assert.doesNotThrow(() => rememberPayment(RETURNED_PAYMENT, blockedStorage));
  assert.equal(findWatchedPayment("https://app.test/loja", blockedStorage), null);
});

test("after the checkout it asks for the confirmation once, and then waits for the order", async () => {
  const confirmed = await watch([], { confirmation: PAID_ORDER });
  assert.deepEqual(confirmed.calls, { confirm: 1, get: 0 });
  assert.deepEqual(confirmed.states, [{ isChecking: false, order: PAID_ORDER, status: "ready" }]);

  const late = await watch([PENDING_ORDER, new Error("one failure"), PENDING_ORDER, PAID_ORDER]);
  assert.deepEqual(late.calls, { confirm: 1, get: 4 });
  assert.deepEqual(late.states[0], { isChecking: true, order: PENDING_ORDER, status: "ready" });
  assert.deepEqual(late.states.at(-1), { isChecking: false, order: PAID_ORDER, status: "ready" });

  const never = await watch([PENDING_ORDER]);
  assert.equal(never.calls.get, 40);
  assert.deepEqual(never.states.at(-1), { isChecking: false, order: PENDING_ORDER, status: "ready" });

  // A person decides, which takes longer than the player waits.
  const reviewedOrder = { ...PENDING_ORDER, isPaymentInReview: true };
  const inReview = await watch([], { confirmation: reviewedOrder });
  assert.deepEqual(inReview.states, [{ isChecking: false, order: reviewedOrder, status: "ready" }]);
});

test("without the return from the checkout it only loads the order", async () => {
  const { calls, states } = await watch([PENDING_ORDER], { isReturn: false });

  assert.deepEqual(calls, { confirm: 0, get: 1 });
  assert.deepEqual(states, [{ isChecking: false, order: PENDING_ORDER, status: "ready" }]);
});

test("tells an order that does not exist from one that could not be loaded", async () => {
  const createError = (status: number) => new ApiError({ serverMessage: null, status });

  assert.deepEqual((await watch([createError(404)])).states, [{ status: "notFound" }]);
  assert.deepEqual((await watch([createError(500)])).states, [{ isSessionRefused: false, status: "failed" }]);
  assert.deepEqual(
    (await watch([PENDING_ORDER, createError(401)])).states.at(-1),
    { isSessionRefused: true, status: "failed" },
  );
});

test("stops when the screen is closed", async () => {
  const abortController = new AbortController();
  const states: PaymentOrderState[] = [];
  await watchPaymentOrder({
    api: { confirmPayment: async () => PENDING_ORDER, getOrder: async () => PENDING_ORDER },
    onChange: (state) => states.push(state),
    signal: abortController.signal,
    wait: async () => abortController.abort(),
    watchedPayment: RETURNED_PAYMENT,
  });

  assert.equal(states.length, 1);
});
