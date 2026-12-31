import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Writable } from "node:stream";
import { inspect } from "node:util";
import { after, before, beforeEach, mock, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import {
  itemPurchaseLogs,
  paymentOrders,
  paymentTransactions,
  storeItems,
  users,
} from "@/db/schema";
import { env } from "@/env";
import { FakeInfinitePay } from "@/integrationTests/fakeInfinitePay";
import {
  createPlayer,
  createSessionCookie,
  getTransferPassItemId,
  getVipItemId,
  HOUR_IN_SECONDS,
  readAchievementCodes,
  readNotifications,
  readPlayerItemQuantity,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { adminRoutes } from "@/plugins/adminRoutes";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { paymentsRoutes } from "@/routes/payments";
import { runPaymentReconciliationOnce } from "@/services/paymentReconciliation";
import { createPaymentWebhookToken } from "@/services/paymentWebhookToken";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const MINUTE_IN_MS = 60_000;
const DAY_IN_MS = 24 * HOUR_IN_SECONDS * 1000;
const PURCHASE_URL = "/players/items/purchase/real-money";
const WEBHOOK_URL = "/payments/infinitepay/webhook";
const PASS_PRICE_CENTS = 499;

let fastify: FastifyInstance;
let provider: FakeInfinitePay;
let httpLog = "";
let userId: string;
let playerId: string;
let playerCookie: string;
let passItemId: string;
let vipItemId: string;

useIntegrationServices({ now: NOW });

before(async () => {
  const logStream = new Writable({
    write(chunk, _encoding, callback) {
      httpLog += chunk;
      callback();
    },
  });
  fastify = Fastify({ logger: { stream: logStream } });
  fastify.setErrorHandler(errorHandler);
  fastify.register(paymentsRoutes);
  fastify.register(protectedRoutes);
  fastify.register(adminRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  httpLog = "";
  mock.method(console, "error", () => {});
  provider = new FakeInfinitePay();
  ({ playerId, userId } = await createPlayer());
  playerCookie = await createSessionCookie(userId);
  passItemId = await getTransferPassItemId();
  vipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  await db.update(storeItems).set({ isAvailableInStore: true });
});

type Method = "GET" | "POST";

async function send(method: Method, url: string, payload?: object, cookie = playerCookie) {
  const response = await fastify.inject({ method, url, payload, headers: { cookie } });

  return { status: response.statusCode, body: response.body ? response.json() : null };
}

function buy(items: object[] = [{ storeItemId: passItemId, quantity: 1 }], cookie = playerCookie) {
  return send("POST", PURCHASE_URL, { items }, cookie);
}

async function createOrder(items?: object[]): Promise<string> {
  const { status, body } = await buy(items);
  assert.equal(status, 201);
  return body.paymentOrderId;
}

function pay(orderNsu: string, payment: Partial<Parameters<FakeInfinitePay["pay"]>[0]> = {}) {
  return provider.pay({
    orderNsu,
    transactionNsu: crypto.randomUUID(),
    invoiceSlug: `slug-${crypto.randomUUID()}`,
    amountCents: PASS_PRICE_CENTS,
    ...payment,
  });
}

type WebhookBody = ReturnType<FakeInfinitePay["pay"]>;

async function sendWebhook(
  payload: WebhookBody,
  token = createPaymentWebhookToken(payload.order_nsu)
) {
  const response = await fastify.inject({
    method: "POST",
    url: `${WEBHOOK_URL}?token=${token}`,
    payload,
  });

  return { status: response.statusCode, body: response.json() };
}

function confirmReturn(paymentOrderId: string, payment: WebhookBody, cookie = playerCookie) {
  return send(
    "POST",
    `/payments/orders/${paymentOrderId}/confirm`,
    { transactionNsu: payment.transaction_nsu, invoiceSlug: payment.invoice_slug },
    cookie
  );
}

async function readOrder(paymentOrderId: string) {
  const [paymentOrder] = await db
    .select()
    .from(paymentOrders)
    .where(eq(paymentOrders.id, paymentOrderId));
  return paymentOrder;
}

async function readOrderStatus(paymentOrderId: string): Promise<string> {
  return (await readOrder(paymentOrderId)).status;
}

/** [status, reviewReason] of the payments of an order. */
async function readTransactions(paymentOrderId: string) {
  const transactions = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.paymentOrderId, paymentOrderId));
  return transactions.map(({ status, reviewReason }) => [status, reviewReason]).sort();
}

const readPasses = () => readPlayerItemQuantity(playerId, passItemId);

async function createAdmin() {
  const [{ adminUserId }] = await db
    .insert(users)
    .values({ name: "Admin", email: "admin@throwaway.test", role: "admin" })
    .returning({ adminUserId: users.id });
  return { adminUserId, adminCookie: await createSessionCookie(adminUserId) };
}

function reconcile(paymentOrderId: string, payment: WebhookBody, adminCookie: string) {
  return send(
    "POST",
    `/admin/payments/orders/${paymentOrderId}/reconcile`,
    {
      confirm: true,
      transactionNsu: payment.transaction_nsu,
      invoiceSlug: payment.invoice_slug,
    },
    adminCookie
  );
}

const cancel = (paymentOrderId: string) =>
  send("POST", `/payments/orders/${paymentOrderId}/cancel`);

const PROCESSED = { success: true, message: null, alreadyProcessed: false };
const ALREADY_PROCESSED = { ...PROCESSED, alreadyProcessed: true };

test("a purchase goes from the order to the inventory, with the prices of the store", async () => {
  const { status, body: checkout } = await buy([
    { storeItemId: passItemId, quantity: 1, unitPriceCents: 1, realMoneyPriceCents: 1 },
    { storeItemId: vipItemId, quantity: 2 },
    { storeItemId: passItemId, quantity: 1 },
  ]);
  const { paymentOrderId } = checkout;
  const amountCents = 2 * PASS_PRICE_CENTS + 2 * 399;

  assert.equal(status, 201);
  const [linkRequest] = provider.linkRequests;
  assert.deepEqual(linkRequest.items.map(({ quantity, price }) => [quantity, price]).sort(), [
    [2, 399],
    [2, PASS_PRICE_CENTS],
  ]);
  assert.equal(linkRequest.order_nsu, paymentOrderId);
  assert.equal(linkRequest.options, undefined);
  const webhookUrl = new URL(linkRequest.webhook_url);
  assert.equal(webhookUrl.origin + webhookUrl.pathname, env.INFINITEPAY_CHECKOUT_WEBHOOK_URL);
  // The token is only in the URL that the provider receives
  const token = webhookUrl.searchParams.get("token")!;
  assert.equal((await readOrder(paymentOrderId)).webhookUrl, env.INFINITEPAY_CHECKOUT_WEBHOOK_URL);

  const pendingOrder = (await send("GET", `/payments/orders/${paymentOrderId}`)).body;
  assert.deepEqual(
    [pendingOrder.status, pendingOrder.amountCents, pendingOrder.checkoutUrl],
    ["pending", amountCents, checkout.checkoutUrl]
  );
  assert.equal(JSON.stringify(pendingOrder).includes(token), false);

  // The buyer can pay the fees of the installments
  const payment = pay(paymentOrderId, { amountCents, paidAmountCents: amountCents + 90 });
  assert.deepEqual(await sendWebhook(payment, token), { status: 200, body: PROCESSED });

  const { body: inventory } = await send("GET", "/players/items");
  assert.deepEqual(
    inventory.items.map(({ id, lots }: { id: string; lots: object[] }) => [id, lots]).sort(),
    [passItemId, vipItemId]
      .map((itemId) => [itemId, [{ quantity: 2, expiresAt: null, expiryType: "never" }]])
      .sort()
  );
  const paidOrder = (await send("GET", `/payments/orders/${paymentOrderId}`)).body;
  assert.deepEqual([paidOrder.status, paidOrder.checkoutUrl], ["paid", null]);
  assert.equal(paidOrder.paidAt, NOW.toISOString());
  const { body: history } = await send("GET", "/players/purchases");
  assert.deepEqual(
    history.purchases
      .map((purchase: Record<string, unknown>) => [
        purchase.paymentMethod,
        purchase.unitPrice,
        purchase.quantity,
      ])
      .sort(),
    [
      ["real_money", 399, 2],
      ["real_money", PASS_PRICE_CENTS, 2],
    ]
  );
  assert.deepEqual((await readNotifications(playerId)).map(({ type }) => type).sort(), [
    "achievement_unlocked",
    "transfer_pass_received",
    "vip_received",
  ]);
  assert.deepEqual(await readAchievementCodes(playerId), ["first_purchase"]);
});

test("the same webhook many times, at the same time or later, credits once and answers 200", async () => {
  const paymentOrderId = await createOrder();
  const payment = pay(paymentOrderId);

  const answers = await Promise.all(Array.from({ length: 20 }, () => sendWebhook(payment)));

  assert.deepEqual(
    answers.map(({ status }) => status),
    Array(20).fill(200)
  );
  assert.equal(answers.filter(({ body }) => !body.alreadyProcessed).length, 1);
  provider.failure = "timeout"; // The provider is not needed anymore
  assert.deepEqual(await sendWebhook(payment), { status: 200, body: ALREADY_PROCESSED });
  assert.equal(await readPasses(), 1);
  assert.equal((await db.select().from(itemPurchaseLogs)).length, 1);
  assert.deepEqual(await readTransactions(paymentOrderId), [["credited", null]]);
  assert.equal((await readNotifications(playerId)).length, 2);
});

test("the webhook, the return to the store and the worker at the same time credit once", async () => {
  const paymentOrderIds = [
    await createOrder(),
    await createOrder([
      { storeItemId: vipItemId, quantity: 1 },
      { storeItemId: passItemId, quantity: 1 },
    ]),
  ];
  const payments = [pay(paymentOrderIds[0]), pay(paymentOrderIds[1], { amountCents: 898 })];
  provider.failure = "network";
  await Promise.all(payments.map((payment) => sendWebhook(payment)));
  provider.failure = null;
  mock.timers.tick(5 * MINUTE_IN_MS);

  const results = await Promise.all([
    ...paymentOrderIds.flatMap((paymentOrderId, index) => [
      sendWebhook(payments[index]),
      confirmReturn(paymentOrderId, payments[index]),
      sendWebhook(payments[index]),
      confirmReturn(paymentOrderId, payments[index]),
    ]),
    runPaymentReconciliationOnce(),
    runPaymentReconciliationOnce(),
  ]);

  assert.ok(results.every((result) => !result || result.status === 200));
  assert.equal(await readPasses(), 2);
  assert.equal(await readPlayerItemQuantity(playerId, vipItemId), 1);
});

test("the database refuses a second credit, even if the order looks unpaid again", async () => {
  const paymentOrderId = await createOrder();
  const payment = pay(paymentOrderId);
  await sendWebhook(payment);

  await db.delete(paymentTransactions);
  await db
    .update(paymentOrders)
    .set({ status: "checkout_created", transactionNsu: null, invoiceSlug: null });

  assert.equal((await sendWebhook(payment)).status, 500);
  assert.equal(await readPasses(), 1);
  assert.equal(await readOrderStatus(paymentOrderId), "checkout_created");
});

test("a webhook without the token of the order is refused before anything is read or asked", async () => {
  const paymentOrderId = await createOrder();
  const otherOrderId = await createOrder([{ storeItemId: vipItemId, quantity: 1 }]);
  const payment = pay(paymentOrderId);
  const databaseReads = mock.method(db, "select");

  for (const token of ["", "wrong", createPaymentWebhookToken(otherOrderId), "a".repeat(43)]) {
    assert.deepEqual(await sendWebhook(payment, token), {
      status: 401,
      body: { error: "invalid_webhook_token", message: "Unauthorized" },
    });
  }

  assert.equal(databaseReads.mock.callCount(), 0);
  databaseReads.mock.restore();
  assert.equal(provider.checksCount, 0);
  assert.equal(await readPasses(), 0);
  assert.deepEqual(await readTransactions(paymentOrderId), []);
});

test("an order that does not exist and a body that cannot be read are refused", async () => {
  assert.equal((await sendWebhook(pay(crypto.randomUUID()))).status, 404);
  assert.equal((await sendWebhook(pay("order\u0000nsu"))).status, 400);

  const payment = pay(await createOrder());
  for (const wrongFields of [
    { amount: 4.99 },
    { amount: "499" },
    { amount: -499 },
    { transaction_nsu: "" },
    { invoice_slug: { $ne: null } },
    { order_nsu: undefined },
  ]) {
    assert.equal((await sendWebhook({ ...payment, ...wrongFields } as WebhookBody)).status, 400);
  }

  assert.equal((await sendWebhook({ ...payment, receipt_url: "a".repeat(40_000) })).status, 413);
  assert.equal(provider.checksCount, 0);
  assert.equal(await readPasses(), 0);
});

test("a payment with another amount is never credited, waits for an admin and is not sent forever", async () => {
  for (const { description, payment, body, reviewReason } of [
    // Anyone can create a cheap link of our account with the number of an order
    {
      description: "cheaper link",
      payment: { amountCents: 100 },
      body: {},
      reviewReason: "amount_mismatch",
    },
    {
      description: "cheaper link and a false webhook",
      payment: { amountCents: 100 },
      body: { amount: PASS_PRICE_CENTS },
      reviewReason: "amount_mismatch",
    },
    {
      description: "other amount in the webhook",
      payment: {},
      body: { amount: 100 },
      reviewReason: "amount_mismatch",
    },
    {
      description: "paid less",
      payment: { paidAmountCents: PASS_PRICE_CENTS - 1 },
      body: {},
      reviewReason: "paid_below_order_amount",
    },
  ]) {
    const paymentOrderId = await createOrder();
    const webhookBody = { ...pay(paymentOrderId, payment), ...body };

    assert.equal((await sendWebhook(webhookBody)).status, 400, description);
    assert.deepEqual(await sendWebhook(webhookBody), { status: 200, body: ALREADY_PROCESSED });
    assert.deepEqual(await readTransactions(paymentOrderId), [["needs_review", reviewReason]]);
    assert.equal(await readOrderStatus(paymentOrderId), "checkout_created");
    assert.equal(await readPasses(), 0);
    await send("POST", `/payments/orders/${paymentOrderId}/cancel`);
  }
});

test("a payment that the provider does not confirm is not credited until it does", async () => {
  const paymentOrderId = await createOrder();
  const payment = pay(crypto.randomUUID()); // Of another order
  const falsePayment = { ...payment, order_nsu: paymentOrderId };

  assert.deepEqual((await sendWebhook(falsePayment)).body.error, "payment_not_confirmed");
  assert.equal((await confirmReturn(paymentOrderId, payment)).status, 400);
  assert.equal(await readPasses(), 0);

  provider.pay({
    orderNsu: paymentOrderId,
    transactionNsu: payment.transaction_nsu,
    invoiceSlug: payment.invoice_slug,
    amountCents: PASS_PRICE_CENTS,
  });
  assert.equal((await sendWebhook(falsePayment)).status, 200);
  assert.equal(await readPasses(), 1);
});

test("a second payment of the same order is not credited and waits for an admin", async () => {
  const paymentOrderId = await createOrder();
  const answers = await Promise.all([
    sendWebhook(pay(paymentOrderId)),
    sendWebhook(pay(paymentOrderId)),
  ]);

  assert.deepEqual(
    answers.map(({ status }) => status),
    [200, 200]
  );
  assert.equal(await readPasses(), 1);
  assert.deepEqual(await readTransactions(paymentOrderId), [
    ["credited", null],
    ["needs_review", "duplicate_payment"],
  ]);
});

test("one payment never credits two orders", async () => {
  const payment = pay(await createOrder());
  await sendWebhook(payment);
  const otherOrderId = await createOrder();

  const reusedPayment = pay(otherOrderId, {
    transactionNsu: payment.transaction_nsu,
    invoiceSlug: payment.invoice_slug,
  });
  assert.equal((await sendWebhook(reusedPayment)).status, 400);

  assert.equal(await readPasses(), 1);
  assert.deepEqual(await readTransactions(otherOrderId), [
    ["needs_review", "used_by_another_order"],
  ]);
});

test("a payment received while the provider does not answer is credited later by the worker", async () => {
  for (const failure of [
    "timeout",
    "network",
    "status_500",
    "invalid_json",
    "invalid_answer",
  ] as const) {
    const paymentOrderId = await createOrder();
    const previousPasses = await readPasses();
    provider.failure = failure;
    assert.equal((await sendWebhook(pay(paymentOrderId))).status, 503, failure);
    assert.equal(await readOrderStatus(paymentOrderId), "checkout_created");
    assert.equal(await readPasses(), previousPasses);

    provider.failure = null;
    await runPaymentReconciliationOnce(); // Too early: the webhook could still be running
    assert.equal(await readPasses(), previousPasses);
    mock.timers.tick(3 * MINUTE_IN_MS);
    await runPaymentReconciliationOnce();
    await runPaymentReconciliationOnce();
    assert.equal(await readPasses(), previousPasses + 1);
    assert.equal(await readOrderStatus(paymentOrderId), "paid");
  }
});

test("the order is never paid without the items: a failure in the credit undoes both", async () => {
  const paymentOrderId = await createOrder();
  const payment = pay(paymentOrderId);
  await db.execute(sql`
    create function fail_credit() returns trigger as $$ begin raise exception 'failed'; end $$ language plpgsql
  `);
  await db.execute(sql`
    create trigger fail_credit before insert on player_items for each row execute function fail_credit()
  `);

  try {
    assert.equal((await sendWebhook(payment)).status, 500);
  } finally {
    await db.execute(sql`drop function fail_credit cascade`);
  }

  assert.equal(await readOrderStatus(paymentOrderId), "checkout_created");
  assert.equal((await db.select().from(itemPurchaseLogs)).length, 0);
  assert.deepEqual(await readTransactions(paymentOrderId), [["received", null]]);
  assert.equal((await sendWebhook(payment)).status, 200);
  assert.equal(await readPasses(), 1);
});

test("a notification that fails neither undoes nor repeats the credit", async () => {
  const payment = pay(await createOrder());
  await db.execute(sql`
    create function fail_notice() returns trigger as $$ begin raise exception 'failed'; end $$ language plpgsql
  `);
  await db.execute(sql`
    create trigger fail_notice before insert on player_notifications for each row execute function fail_notice()
  `);

  try {
    assert.deepEqual(await sendWebhook(payment), { status: 200, body: PROCESSED });
    assert.deepEqual(await sendWebhook(payment), { status: 200, body: ALREADY_PROCESSED });
  } finally {
    await db.execute(sql`drop function fail_notice cascade`);
  }

  assert.equal(await readPasses(), 1);
});

test("a payment that is never confirmed ends in the list of the admin, who can check it again", async () => {
  const paymentOrderId = await createOrder();
  const payment = { ...pay(crypto.randomUUID()), order_nsu: paymentOrderId };
  await sendWebhook(payment);
  const checksBefore = provider.checksCount;

  for (let hour = 0; hour < 48; hour += 1) {
    mock.timers.tick(HOUR_IN_SECONDS * 1000);
    await runPaymentReconciliationOnce();
  }

  assert.ok(provider.checksCount - checksBefore <= 11);
  assert.deepEqual(await readTransactions(paymentOrderId), [["needs_review", "not_confirmed"]]);
  const { adminCookie } = await createAdmin();
  const askToReconcile = () => reconcile(paymentOrderId, payment, adminCookie);
  assert.equal((await askToReconcile()).status, 400); // The admin cannot credit what was not paid
  assert.equal(await readPasses(), 0);

  provider.pay({
    orderNsu: paymentOrderId,
    transactionNsu: payment.transaction_nsu,
    invoiceSlug: payment.invoice_slug,
    amountCents: PASS_PRICE_CENTS,
  });
  assert.deepEqual((await askToReconcile()).body, { outcome: "credited", isRepeated: false });
  assert.deepEqual((await askToReconcile()).body, { outcome: "credited", isRepeated: true });
  assert.equal(await readPasses(), 1);
});

test("a repeated purchase request, at the same time or later, uses the same order", async () => {
  const answers = await Promise.all(Array.from({ length: 5 }, () => buy()));
  const [created] = answers.filter(({ status }) => status === 201);

  assert.ok(answers.every(({ status }) => status === 201 || status === 409));
  assert.deepEqual((await buy()).body, created.body);
  assert.equal(provider.linkRequests.length, 1);
  assert.equal((await db.select().from(paymentOrders)).length, 1);

  // Another cart, or the same one after it is paid, is another purchase
  const otherOrderId = await createOrder([{ storeItemId: passItemId, quantity: 2 }]);
  assert.notEqual(otherOrderId, created.body.paymentOrderId);
  await sendWebhook(pay(created.body.paymentOrderId));
  assert.notEqual(await createOrder(), created.body.paymentOrderId);
});

test("a new price does not change an open order, and is used by the next one", async () => {
  const paymentOrderId = await createOrder();
  await db
    .update(storeItems)
    .set({ realMoneyPriceCents: 9_999 })
    .where(eq(storeItems.id, passItemId));

  const newOrderId = await createOrder();
  assert.notEqual(newOrderId, paymentOrderId);
  assert.equal((await readOrder(newOrderId)).amountCents, 9_999);
  assert.equal((await sendWebhook(pay(paymentOrderId))).status, 200);
  assert.equal((await sendWebhook(pay(newOrderId))).status, 400);
  assert.equal(await readPasses(), 1);
});

test("a checkout that cannot be created leaves a failed order, and the player can try again", async () => {
  for (const failure of [
    "timeout",
    "network",
    "status_500",
    "invalid_json",
    "invalid_answer",
  ] as const) {
    provider.failure = failure;
    assert.deepEqual(await buy(), {
      status: 502,
      body: { error: "checkout_unavailable", message: "The checkout could not be created." },
    });
  }

  const failedOrders = await db.select().from(paymentOrders);
  assert.deepEqual(
    failedOrders.map(({ status, checkoutUrl }) => [status, checkoutUrl]),
    Array(5).fill(["failed", null])
  );
  provider.failure = null;
  await createOrder();
  assert.equal(await readPasses(), 0);
});

test("a checkout whose request was interrupted is created again with the same order", async () => {
  const paymentOrderId = await createOrder();
  await db.update(paymentOrders).set({ status: "pending", checkoutUrl: null }); // As after a crash

  assert.equal((await buy()).body.error, "checkout_in_progress");
  mock.timers.tick(31_000);
  const answers = await Promise.all([buy(), buy(), buy()]);

  const createdOrders = answers.filter(({ status }) => status === 201);
  assert.ok(createdOrders.length >= 1);
  assert.ok(createdOrders.every(({ body }) => body.paymentOrderId === paymentOrderId));
  assert.equal(provider.linkRequests.length, 2);
  assert.deepEqual(provider.linkRequests[0], provider.linkRequests[1]);
});

test("only what is on sale in real money can be bought, with a limit", async () => {
  await db
    .update(storeItems)
    .set({ isAvailableInStore: false })
    .where(eq(storeItems.id, vipItemId));
  const pass = { storeItemId: passItemId };

  for (const [items, status, error] of [
    [[{ storeItemId: vipItemId, quantity: 1 }], 400, "store_item_not_for_sale"],
    [[{ storeItemId: crypto.randomUUID(), quantity: 1 }], 404, "store_item_not_found"],
    [
      [
        { ...pass, quantity: 20 },
        { ...pass, quantity: 1 },
      ],
      400,
      "invalid_cart",
    ],
    [[{ ...pass, quantity: 21 }], 400, "ValidationError"],
    [[{ ...pass, quantity: 0 }], 400, "ValidationError"],
    [[{ ...pass, quantity: -1 }], 400, "ValidationError"],
    [[{ ...pass, quantity: 1.5 }], 400, "ValidationError"],
    [[], 400, "ValidationError"],
  ] as const) {
    const answer = await buy([...items]);
    assert.deepEqual([answer.status, answer.body.error], [status, error]);
  }

  assert.deepEqual(await db.select().from(paymentOrders), []);
  assert.equal(provider.linkRequests.length, 0);
});

test("an item sold only for coins or below the minimum payment is refused", async () => {
  await db.update(storeItems).set({ realMoneyPriceCents: 99 }).where(eq(storeItems.id, passItemId));
  assert.equal((await buy()).body.error, "amount_below_minimum");
  await db
    .update(storeItems)
    .set({ pricingType: "coins_only", realMoneyPriceCents: null })
    .where(eq(storeItems.id, passItemId));
  assert.equal((await buy()).body.error, "store_item_not_for_sale");
  assert.deepEqual(await db.select().from(paymentOrders), []);
});

test("the messages out of order: an order paid before its checkout is saved is credited", async () => {
  // Paid while the answer with the link was still on its way
  const paidFirstOrderId = await createOrder();
  await db.update(paymentOrders).set({ status: "pending", checkoutUrl: null });
  assert.equal((await sendWebhook(pay(paidFirstOrderId))).status, 200);
  assert.equal(await readOrderStatus(paidFirstOrderId), "paid");
  assert.equal((await cancel(paidFirstOrderId)).body.error, "payment_order_not_open");
  assert.equal(await readOrderStatus(paidFirstOrderId), "paid");
  assert.equal(await readPasses(), 1);
});

test("an order that failed, was cancelled or expired is never credited without an admin", async () => {
  const { adminCookie, adminUserId } = await createAdmin();
  const cancelledOrderId = await createOrder();
  assert.equal((await cancel(cancelledOrderId)).status, 204);
  assert.equal((await cancel(cancelledOrderId)).status, 204);
  const failedOrderId = await createOrder();
  await db
    .update(paymentOrders)
    .set({ status: "failed" })
    .where(eq(paymentOrders.id, failedOrderId));
  const expiredOrderId = await createOrder();
  await db
    .update(paymentOrders)
    .set({ status: "expired" })
    .where(eq(paymentOrders.id, expiredOrderId));

  for (const [paymentOrderId, status, credit] of [
    [cancelledOrderId, "cancelled", 1],
    [failedOrderId, "failed", 2],
    [expiredOrderId, "expired", 3],
  ] as const) {
    const payment = pay(paymentOrderId);

    // The link still works for the provider, and nothing is wrong with its message
    assert.deepEqual(await sendWebhook(payment), { status: 200, body: PROCESSED });
    const answers = await Promise.all([
      sendWebhook(payment),
      sendWebhook(payment),
      confirmReturn(paymentOrderId, payment),
      runPaymentReconciliationOnce(),
    ]);
    assert.deepEqual(answers[0], { status: 200, body: ALREADY_PROCESSED });
    assert.deepEqual(
      [answers[2].body.status, answers[2].body.isPaymentInReview, answers[2].body.checkoutUrl],
      [status, true, null]
    );
    assert.equal(await readOrderStatus(paymentOrderId), status);
    assert.deepEqual(await readTransactions(paymentOrderId), [["needs_review", "order_not_open"]]);
    assert.equal(await readPasses(), credit - 1);

    const reconciliations = await Promise.all(
      Array.from({ length: 3 }, () => reconcile(paymentOrderId, payment, adminCookie))
    );
    assert.deepEqual(reconciliations.map(({ body }) => [body.outcome, body.isRepeated]).sort(), [
      ["credited", false],
      ["credited", true],
      ["credited", true],
    ]);
    assert.equal(await readOrderStatus(paymentOrderId), "paid");
    assert.equal(await readPasses(), credit);
    assert.equal(
      (await send("GET", `/payments/orders/${paymentOrderId}`)).body.isPaymentInReview,
      false
    );
    // Who accepted it, and why it was needed
    const [transaction] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.paymentOrderId, paymentOrderId));
    assert.deepEqual(
      [transaction.status, transaction.reviewReason, transaction.reviewedBy],
      ["credited", "order_not_open", adminUserId]
    );
  }
});

test("an old link of an item withdrawn and with another price is not credited at the old price", async () => {
  const paymentOrderId = await createOrder([{ storeItemId: passItemId, quantity: 20 }]);
  mock.timers.tick(2 * DAY_IN_MS);
  await runPaymentReconciliationOnce();
  assert.equal(await readOrderStatus(paymentOrderId), "expired");

  mock.timers.tick(58 * DAY_IN_MS);
  await db
    .update(storeItems)
    .set({ isAvailableInStore: false, realMoneyPriceCents: 9_999 })
    .where(eq(storeItems.id, passItemId));
  const payment = pay(paymentOrderId, { amountCents: 20 * PASS_PRICE_CENTS });
  assert.equal((await sendWebhook(payment)).status, 200);
  mock.timers.tick(5 * MINUTE_IN_MS);
  await runPaymentReconciliationOnce();

  assert.equal(await readPasses(), 0);
  assert.deepEqual(await db.select().from(itemPurchaseLogs), []);
  assert.equal(await readOrderStatus(paymentOrderId), "expired");
  const { adminCookie, adminUserId } = await createAdmin();
  const { reviews } = (await send("GET", "/admin/payments/reviews", undefined, adminCookie)).body;
  assert.deepEqual(
    reviews.map(({ id, reviewReason, order }: Record<string, unknown>) => [
      typeof id,
      reviewReason,
      order,
    ]),
    [["string", "order_not_open", { status: "expired", amountCents: 20 * PASS_PRICE_CENTS }]]
  );

  // Refunded in the account of the provider: after that, it cannot be credited by mistake
  const resolution = await send(
    "POST",
    `/admin/payments/reviews/${reviews[0].id}/resolve`,
    { confirm: true },
    adminCookie
  );
  assert.equal(resolution.status, 204);
  assert.deepEqual((await reconcile(paymentOrderId, payment, adminCookie)).body, {
    error: "payment_transaction_not_in_review",
    message: "The payment is not waiting for a review.",
  });
  assert.deepEqual(await sendWebhook(payment), { status: 200, body: ALREADY_PROCESSED });
  assert.deepEqual(await readTransactions(paymentOrderId), [["resolved", "order_not_open"]]);
  const [{ reviewedBy }] = await db.select().from(paymentTransactions);
  assert.equal(reviewedBy, adminUserId);
  assert.equal(await readPasses(), 0);
});

test("a payment decided while the provider is asked about it is not decided again", async () => {
  const { adminCookie } = await createAdmin();
  const createLatePayment = async () => {
    const paymentOrderId = await createOrder();
    await cancel(paymentOrderId);
    const payment = pay(paymentOrderId);
    await sendWebhook(payment);
    const [{ id }] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.paymentOrderId, paymentOrderId));
    const resolve = () =>
      send("POST", `/admin/payments/reviews/${id}/resolve`, { confirm: true }, adminCookie);

    return { paymentOrderId, payment, resolve };
  };

  // Another admin refunded it in the meantime
  const refunded = await createLatePayment();
  provider.duringNextCheck = refunded.resolve;
  const refusal = await reconcile(refunded.paymentOrderId, refunded.payment, adminCookie);
  assert.deepEqual(
    [refusal.status, refusal.body.error],
    [409, "payment_transaction_not_in_review"]
  );
  assert.equal(await readOrderStatus(refunded.paymentOrderId), "cancelled");
  assert.deepEqual(await readTransactions(refunded.paymentOrderId), [
    ["resolved", "order_not_open"],
  ]);
  assert.equal(await readPasses(), 0);

  // The order was cancelled in the meantime
  const cancelledOrderId = await createOrder();
  provider.duringNextCheck = () => cancel(cancelledOrderId);
  assert.equal((await sendWebhook(pay(cancelledOrderId))).status, 200);
  assert.equal(await readOrderStatus(cancelledOrderId), "cancelled");
  assert.deepEqual(await readTransactions(cancelledOrderId), [["needs_review", "order_not_open"]]);
  assert.equal(await readPasses(), 0);

  // At the same time, only one of them wins
  const { paymentOrderId, payment, resolve } = await createLatePayment();
  const [reconciliation, resolution] = await Promise.all([
    reconcile(paymentOrderId, payment, adminCookie),
    resolve(),
  ]);
  const isCredited = reconciliation.status === 200;
  assert.equal(resolution.status, isCredited ? 409 : 204);
  assert.equal(await readPasses(), isCredited ? 1 : 0);
});

test("an order past its day is expired even if the worker did not save it yet", async () => {
  const lastMomentOrderId = await createOrder();
  mock.timers.tick(1);
  const lateOrderId = await createOrder([{ storeItemId: passItemId, quantity: 2 }]);
  await db
    .update(paymentOrders)
    .set({ createdAt: new Date(NOW.getTime() - 1) })
    .where(eq(paymentOrders.id, lateOrderId));
  mock.timers.tick(DAY_IN_MS - 1);
  playerCookie = await createSessionCookie(userId);

  // Exactly one day old: the last moment
  assert.equal((await sendWebhook(pay(lastMomentOrderId))).status, 200);
  assert.equal(await readOrderStatus(lastMomentOrderId), "paid");
  assert.equal(await readPasses(), 1);

  // The app does not offer the link anymore
  const { body } = await send("GET", `/payments/orders/${lateOrderId}`);
  assert.deepEqual([body.status, body.checkoutUrl], ["expired", null]);
  const latePayment = pay(lateOrderId, { amountCents: 2 * PASS_PRICE_CENTS });
  assert.equal((await sendWebhook(latePayment)).status, 200);
  assert.equal(await readOrderStatus(lateOrderId), "checkout_created");
  assert.deepEqual(await readTransactions(lateOrderId), [["needs_review", "order_not_open"]]);
  assert.equal(await readPasses(), 1);
});

test("a late payment confirmed only by the worker or by the return of the player is not credited", async () => {
  const workerOrderId = await createOrder();
  const returnOrderId = await createOrder([{ storeItemId: passItemId, quantity: 2 }]);
  mock.timers.tick(DAY_IN_MS + 1);
  playerCookie = await createSessionCookie(userId);
  provider.failure = "network";
  assert.equal((await sendWebhook(pay(workerOrderId))).status, 503);
  provider.failure = null;
  mock.timers.tick(3 * MINUTE_IN_MS);

  await runPaymentReconciliationOnce();
  const returned = await confirmReturn(
    returnOrderId,
    pay(returnOrderId, { amountCents: 2 * PASS_PRICE_CENTS })
  );

  assert.deepEqual([returned.status, returned.body.isPaymentInReview], [200, true]);
  for (const paymentOrderId of [workerOrderId, returnOrderId]) {
    assert.equal(await readOrderStatus(paymentOrderId), "expired");
    assert.deepEqual(await readTransactions(paymentOrderId), [["needs_review", "order_not_open"]]);
  }
  assert.equal(await readPasses(), 0);
});

test("the webhooks of one order can only save a few payments, and the real one is still credited", async () => {
  const paymentOrderId = await createOrder();
  const sendFalseWebhook = async () => {
    const falsePayment = { ...pay(crypto.randomUUID()), order_nsu: paymentOrderId };
    return (await sendWebhook(falsePayment)).status;
  };
  for (let sentCount = 0; sentCount < 9; sentCount += 1) {
    assert.equal(await sendFalseWebhook(), 400);
  }
  const statuses = await Promise.all(Array.from({ length: 8 }, sendFalseWebhook));

  assert.deepEqual(statuses.sort(), [400, ...Array(7).fill(429)]);
  assert.equal((await readTransactions(paymentOrderId)).length, 10);
  assert.equal(provider.checksCount, 10);

  const payment = pay(paymentOrderId);
  assert.equal((await sendWebhook(payment)).body.error, "too_many_payments");
  assert.equal((await confirmReturn(paymentOrderId, payment)).body.status, "paid");
  assert.equal(await readPasses(), 1);
});

test("the first webhook and the return of the player at the same time do not block each other", async () => {
  for (let quantity = 1; quantity <= 8; quantity += 1) {
    const paymentOrderId = await createOrder([{ storeItemId: passItemId, quantity }]);
    const payment = pay(paymentOrderId, { amountCents: quantity * PASS_PRICE_CENTS });
    const answers = await Promise.all([
      confirmReturn(paymentOrderId, payment),
      sendWebhook(payment),
      confirmReturn(paymentOrderId, payment),
      sendWebhook(payment),
    ]);

    assert.deepEqual(
      answers.map(({ status }) => status),
      [200, 200, 200, 200]
    );
  }

  assert.equal(await readPasses(), 36);
});

test("an order expires after one day, and the next purchase does not use its link", async () => {
  const paymentOrderId = await createOrder();
  const otherOrderId = await createOrder([{ storeItemId: vipItemId, quantity: 1 }]);
  mock.timers.tick(DAY_IN_MS - 1);
  await runPaymentReconciliationOnce();
  assert.equal(await readOrderStatus(paymentOrderId), "checkout_created");

  mock.timers.tick(2);
  playerCookie = await createSessionCookie(userId);
  // The purchase does not wait for the worker to stop using the old link
  assert.notEqual(await createOrder(), paymentOrderId);
  await runPaymentReconciliationOnce();
  assert.equal(await readOrderStatus(paymentOrderId), "expired");
  assert.equal(await readOrderStatus(otherOrderId), "expired");
});

test("a refund is recorded by an admin, keeps the items and cannot be undone by a webhook", async () => {
  const paymentOrderId = await createOrder();
  const payment = pay(paymentOrderId);
  const { adminCookie } = await createAdmin();
  const refund = (body: object = { confirm: true }) =>
    send("POST", `/admin/payments/orders/${paymentOrderId}/refund`, body, adminCookie);

  assert.equal((await refund()).body.error, "payment_order_not_paid");
  await sendWebhook(payment);
  assert.equal((await refund({})).status, 400);
  assert.equal((await refund()).status, 204);
  assert.equal((await refund()).status, 204);

  assert.equal((await readOrder(paymentOrderId)).refundedAt?.toISOString(), NOW.toISOString());
  assert.deepEqual(await sendWebhook(payment), { status: 200, body: ALREADY_PROCESSED });
  assert.equal((await sendWebhook(pay(paymentOrderId))).status, 200);
  assert.equal(await readOrderStatus(paymentOrderId), "refunded");
  assert.equal(await readPasses(), 1);

  const { body } = await send(
    "GET",
    "/admin/payments/orders?status=refunded",
    undefined,
    adminCookie
  );
  assert.deepEqual([body.total, body.orders[0].id], [1, paymentOrderId]);
  assert.equal(JSON.stringify(body).includes("@"), false);
  const readReviews = () => send("GET", "/admin/payments/reviews", undefined, adminCookie);
  const { reviews } = (await readReviews()).body;
  assert.deepEqual(
    [reviews.length, reviews[0].reviewReason, reviews[0].player.id],
    [1, "duplicate_payment", playerId]
  );
  const resolve = () =>
    send(
      "POST",
      `/admin/payments/reviews/${reviews[0].id}/resolve`,
      { confirm: true },
      adminCookie
    );
  assert.equal((await resolve()).status, 204);
  assert.equal((await resolve()).status, 409);
  assert.equal((await readReviews()).body.total, 0);
});

test("an order is only seen, confirmed and cancelled by its player, and reviewed by an admin", async () => {
  const paymentOrderId = await createOrder();
  const payment = pay(paymentOrderId);
  const otherPlayer = await createPlayer();
  const otherCookie = await createSessionCookie(otherPlayer.userId);

  const requests: Array<[Method, string, object?]> = [
    ["GET", `/payments/orders/${paymentOrderId}`],
    [
      "POST",
      `/payments/orders/${paymentOrderId}/confirm`,
      { transactionNsu: payment.transaction_nsu, invoiceSlug: payment.invoice_slug },
    ],
    ["POST", `/payments/orders/${paymentOrderId}/cancel`],
  ];
  for (const [method, url, payload] of requests) {
    assert.equal((await send(method, url, payload, otherCookie)).status, 404);
    assert.equal((await send(method, url, payload, "")).status, 401);
  }
  for (const [method, url] of [
    ["GET", "/admin/payments/orders"],
    ["GET", "/admin/payments/reviews"],
    ["POST", `/admin/payments/orders/${paymentOrderId}/refund`],
    ["POST", `/admin/payments/orders/${paymentOrderId}/reconcile`],
  ] as const) {
    assert.equal((await send(method, url, { confirm: true })).status, 403);
  }
  assert.equal((await send("POST", PURCHASE_URL, { items: [] }, "")).status, 401);
  assert.equal(await readOrderStatus(paymentOrderId), "checkout_created");

  const confirmed = await confirmReturn(paymentOrderId, payment);
  assert.deepEqual([confirmed.status, confirmed.body.status], [200, "paid"]);
  assert.equal(await readPlayerItemQuantity(otherPlayer.playerId, passItemId), 0);
  assert.equal(await readPasses(), 1);
});

test("the purchases of a player and the webhooks of an address are limited", async () => {
  const answers = [];
  for (let quantity = 1; quantity <= 11; quantity += 1) {
    answers.push((await buy([{ storeItemId: passItemId, quantity }])).status);
  }
  assert.deepEqual(answers, [...Array(10).fill(201), 429]);

  const payment = pay(crypto.randomUUID());
  const statuses = await Promise.all(
    Array.from({ length: 301 }, async () => (await sendWebhook(payment, "wrong")).status)
  );
  assert.equal(statuses.filter((status) => status === 401).length, 300);
  assert.equal(statuses.filter((status) => status === 429).length, 1);
});

test("with the API key, a link accepts one payment and ends with its order", async () => {
  (env as { INFINITEPAY_API_KEY?: string }).INFINITEPAY_API_KEY = "inchk_fake";

  try {
    await createOrder();
  } finally {
    (env as { INFINITEPAY_API_KEY?: string }).INFINITEPAY_API_KEY = undefined;
  }

  assert.deepEqual(provider.linkRequests[0].options, {
    single_payment: true,
    valid_until: new Date(NOW.getTime() + DAY_IN_MS).toISOString(),
  });
  assert.deepEqual(provider.apiKeys, ["inchk_fake"]);
});

test("no token, secret, email or body of the provider is logged or answered", async () => {
  const consoleMocks = (["log", "error", "warn"] as const).map((methodName) =>
    mock.method(console, methodName, () => {})
  );
  const [{ email }] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  const answers = [];

  provider.failure = "status_500";
  answers.push(await buy());
  provider.failure = "invalid_json";
  answers.push(await buy());
  provider.failure = null;
  const paymentOrderId = await createOrder();
  const payment = pay(paymentOrderId);
  const token = createPaymentWebhookToken(paymentOrderId);
  answers.push(await sendWebhook(payment, "wrong-token"));
  provider.failure = "status_500";
  answers.push(await sendWebhook(payment));
  provider.failure = null;
  answers.push(await sendWebhook({ ...payment, amount: 1 }));
  answers.push(await sendWebhook(payment));

  const output =
    httpLog +
    inspect(
      [
        consoleMocks.map((consoleMock) => consoleMock.mock.calls.map((call) => call.arguments)),
        answers,
      ],
      { depth: null }
    );
  assert.match(httpLog, /POST \/payments\/infinitepay\/webhook from/);
  assert.match(httpLog, /Payment webhook refused/);
  assert.match(output, /needs review reason=amount_mismatch/);
  assert.match(output, /InfinitePay answered with status 500: internal_error/);
  assert.doesNotMatch(inspect(answers, { depth: null }), /InfinitePay|internal_error/);
  for (const secret of [
    token,
    "wrong-token",
    env.INFINITEPAY_WEBHOOK_SECRET,
    email,
    payment.receipt_url,
    "echo",
  ]) {
    assert.equal(output.includes(secret), false, secret);
  }
});
