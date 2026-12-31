import { z } from "zod";
import { type CaptureMethod } from "@/db/schema";
import { env } from "@/env";
import { PaymentError } from "@/services/paymentError";
import { buildPaymentWebhookUrl } from "@/services/paymentWebhookToken";

// Documentation: https://www.infinitepay.io/checkout-documentacao
const CHECKOUT_LINKS_PATH = "/links";
const PAYMENT_CHECK_PATH = "/payment_check";
const REQUEST_TIMEOUT_MS = 10000;

interface InfinitePayCheckoutItemInput {
  quantity: number;
  price: number;
  description: string;
}

interface CreateInfinitePayCheckoutInput {
  orderNsu: string;
  customerName: string;
  customerEmail: string;
  items: InfinitePayCheckoutItemInput[];
  validUntil: Date;
}

interface CheckInfinitePayPaymentInput {
  orderNsu: string;
  transactionNsu: string;
  invoiceSlug: string;
}

export type InfinitePayPaymentCheck =
  | { isPaid: false }
  | {
      isPaid: true;
      amountCents: number;
      paidAmountCents: number;
      captureMethod: CaptureMethod | null;
    };

const checkoutResponseSchema = z.object({ url: z.url({ protocol: /^https$/ }) });

// The documentation says that `paid: true` only comes when the order, the transaction and the slug match.
const paymentCheckResponseSchema = z.union([
  z.object({
    success: z.literal(true),
    paid: z.literal(true),
    amount: z.int().positive(),
    paid_amount: z.int().positive(),
    // A new method of the provider must not keep a paid order from being delivered
    capture_method: z.enum(["credit_card", "pix"]).nullable().catch(null),
  }),
  z.object({ success: z.boolean(), paid: z.literal(false) }),
  z.object({ success: z.literal(false) }),
]);

/** Only its short code, such as `external_checkout_not_enabled`: the rest of the answer can have personal data. */
function readProviderErrorCode(responseText: string): string {
  try {
    const { error } = JSON.parse(responseText) as { error?: unknown };

    return typeof error === "string" && /^[a-z_]{1,64}$/.test(error) ? error : "unknown";
  } catch {
    return "unknown";
  }
}

function createUnavailableError(reason: string): PaymentError {
  return new PaymentError(
    "payment_provider_unavailable",
    "The payment provider is not available.",
    { cause: new Error(`InfinitePay ${reason}`) }
  );
}

// Never throws the error of `fetch`, of the JSON or of the schema: they can have what was sent or received.
async function postJson<Response>(
  path: string,
  payload: Record<string, unknown>,
  responseSchema: z.ZodType<Response>
): Promise<Response> {
  let response: globalThis.Response;
  let responseText: string;

  try {
    response = await fetch(new URL(path, env.INFINITEPAY_API_BASE_URL), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(env.INFINITEPAY_API_KEY ? { "X-Api-Key": env.INFINITEPAY_API_KEY } : {}),
      },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    responseText = await response.text();
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
    throw createUnavailableError(`did not answer: ${reason}`);
  }

  if (!response.ok) {
    throw createUnavailableError(
      `answered with status ${response.status}: ${readProviderErrorCode(responseText)}`
    );
  }

  try {
    return responseSchema.parse(JSON.parse(responseText));
  } catch {
    throw createUnavailableError("answered something that cannot be read");
  }
}

// The same input always makes the same request, for which the provider can return the same link.
export async function createInfinitePayCheckoutLink({
  orderNsu,
  customerName,
  customerEmail,
  items,
  validUntil,
}: CreateInfinitePayCheckoutInput): Promise<{ url: string }> {
  return postJson(
    CHECKOUT_LINKS_PATH,
    {
      handle: env.INFINITEPAY_HANDLE,
      order_nsu: orderNsu,
      redirect_url: env.INFINITEPAY_CHECKOUT_REDIRECT_URL,
      // Only tells about paid orders. The other events, as `refunded`, need the `webhook` object: see README.md
      webhook_url: buildPaymentWebhookUrl(orderNsu),
      customer: {
        name: customerName,
        email: customerEmail,
      },
      items,
      // The provider only accepts options with the API key
      ...(env.INFINITEPAY_API_KEY
        ? { options: { single_payment: true, valid_until: validUntil.toISOString() } }
        : {}),
    },
    checkoutResponseSchema
  );
}

export async function checkInfinitePayPayment({
  orderNsu,
  transactionNsu,
  invoiceSlug,
}: CheckInfinitePayPaymentInput): Promise<InfinitePayPaymentCheck> {
  const response = await postJson(
    PAYMENT_CHECK_PATH,
    {
      handle: env.INFINITEPAY_HANDLE,
      order_nsu: orderNsu,
      transaction_nsu: transactionNsu,
      slug: invoiceSlug,
    },
    paymentCheckResponseSchema
  );

  if (!("amount" in response)) {
    return { isPaid: false };
  }

  return {
    isPaid: true,
    amountCents: response.amount,
    paidAmountCents: response.paid_amount,
    captureMethod: response.capture_method,
  };
}
