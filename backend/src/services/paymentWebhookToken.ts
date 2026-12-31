import crypto from "node:crypto";
import { env } from "@/env";

const TOKEN_PARAMETER = "token";

/**
 * The provider does not sign its webhooks (https://www.infinitepay.io/checkout-documentacao), so each order has
 * its own webhook URL, with a token that only this API can create. It proves that who calls the webhook got
 * the URL from us or from the provider, only for this order. The payment itself is always confirmed with the provider.
 */
export function createPaymentWebhookToken(orderNsu: string): string {
  return crypto
    .createHmac("sha256", env.INFINITEPAY_WEBHOOK_SECRET)
    .update(`payment_webhook:v1:${orderNsu}`)
    .digest("base64url");
}

export function isPaymentWebhookTokenValid(orderNsu: string, token: string): boolean {
  const expectedToken = Buffer.from(createPaymentWebhookToken(orderNsu));
  const receivedToken = Buffer.from(token);

  // `timingSafeEqual` needs the same length, which is not a secret
  return (
    receivedToken.length === expectedToken.length &&
    crypto.timingSafeEqual(receivedToken, expectedToken)
  );
}

export function buildPaymentWebhookUrl(orderNsu: string): string {
  const webhookUrl = new URL(env.INFINITEPAY_CHECKOUT_WEBHOOK_URL);
  webhookUrl.searchParams.set(TOKEN_PARAMETER, createPaymentWebhookToken(orderNsu));

  return webhookUrl.href;
}
