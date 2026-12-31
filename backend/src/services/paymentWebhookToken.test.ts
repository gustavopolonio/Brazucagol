import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const ORDER_NSU = "3a4c4f8e-0a53-4b6e-9b1e-0d1f5b5f7a11";
const OTHER_ORDER_NSU = "3a4c4f8e-0a53-4b6e-9b1e-0d1f5b5f7a12";
const mockedEnvironment = {
  INFINITEPAY_WEBHOOK_SECRET: "unit-tests-webhook-secret-unit-tests",
  INFINITEPAY_CHECKOUT_WEBHOOK_URL: "https://api.test/webhook",
};

let webhookToken: typeof import("@/services/paymentWebhookToken");

before(async () => {
  mockModule("../env/index.ts", { env: mockedEnvironment });
  webhookToken = await import("@/services/paymentWebhookToken");
});

test("only the token of the order is accepted", () => {
  const token = webhookToken.createPaymentWebhookToken(ORDER_NSU);

  assert.equal(webhookToken.isPaymentWebhookTokenValid(ORDER_NSU, token), true);
  assert.match(token, /^[\w-]{43}$/);

  for (const wrongToken of [
    "",
    token.slice(1),
    `${token}a`,
    `${token.startsWith("a") ? "b" : "a"}${token.slice(1)}`,
    token.toLowerCase() === token ? token.toUpperCase() : token.toLowerCase(),
    "é".repeat(token.length),
    webhookToken.createPaymentWebhookToken(OTHER_ORDER_NSU),
    mockedEnvironment.INFINITEPAY_WEBHOOK_SECRET,
  ]) {
    assert.equal(webhookToken.isPaymentWebhookTokenValid(ORDER_NSU, wrongToken), false, wrongToken);
  }
});

test("a token made with another secret is refused", () => {
  const token = webhookToken.createPaymentWebhookToken(ORDER_NSU);
  const previousSecret = mockedEnvironment.INFINITEPAY_WEBHOOK_SECRET;
  mockedEnvironment.INFINITEPAY_WEBHOOK_SECRET = "another-webhook-secret-another-webhook";

  try {
    assert.equal(webhookToken.isPaymentWebhookTokenValid(ORDER_NSU, token), false);
  } finally {
    mockedEnvironment.INFINITEPAY_WEBHOOK_SECRET = previousSecret;
  }
});

test("the webhook URL of an order has its token, and keeps the query that was already there", () => {
  mockedEnvironment.INFINITEPAY_CHECKOUT_WEBHOOK_URL = "https://api.test/webhook?source=store";
  const webhookUrl = new URL(webhookToken.buildPaymentWebhookUrl(ORDER_NSU));

  assert.equal(webhookUrl.origin + webhookUrl.pathname, "https://api.test/webhook");
  assert.equal(webhookUrl.searchParams.get("source"), "store");
  assert.equal(
    webhookUrl.searchParams.get("token"),
    webhookToken.createPaymentWebhookToken(ORDER_NSU)
  );
});
