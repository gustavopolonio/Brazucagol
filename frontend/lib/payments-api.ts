import { apiClient, type createApiClient } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

const PAYMENT_ORDER_STATUSES = ["pending", "paid", "failed", "cancelled", "expired", "refunded"] as const;

/** One purchase with real money, of `GET /payments/orders/:paymentOrderId`. */
export type PaymentOrder = {
  amountCents: number;
  /** Only while it can be paid. */
  checkoutUrl: string | null;
  id: string;
  /** A payment of it waits for a person of the team. */
  isPaymentInReview: boolean;
  items: { name: string; quantity: number }[];
  status: (typeof PAYMENT_ORDER_STATUSES)[number];
};

/** What the checkout adds to the address when the player comes back. Only the server can say if it is true. */
export type PaymentReturn = {
  invoiceSlug: string;
  paymentOrderId: string;
  transactionNsu: string;
};

/** The page of the payment provider, or `null` when the answer is not an https address. */
function readCheckoutUrl(value: unknown): string | null {
  try {
    const { href, protocol } = new URL(String(value));

    return protocol === "https:" ? href : null;
  } catch {
    return null;
  }
}

function readPaymentOrder(response: unknown): PaymentOrder {
  const order = response as Unverified<PaymentOrder & { paymentOrderId: string }>;
  const status = PAYMENT_ORDER_STATUSES.find((knownStatus) => knownStatus === order?.status);

  if (
    !status ||
    typeof order?.paymentOrderId !== "string" ||
    !Number.isInteger(order.amountCents) ||
    !Array.isArray(order.items)
  ) {
    throw new Error("The API answered with a purchase that cannot be read");
  }

  return {
    amountCents: Number(order.amountCents),
    checkoutUrl: readCheckoutUrl(order.checkoutUrl),
    id: order.paymentOrderId,
    isPaymentInReview: order.isPaymentInReview === true,
    items: order.items.map(({ name, quantity }) => ({ name: String(name), quantity: Number(quantity) })),
    status,
  };
}

export function createPaymentsApi(client: ApiClient) {
  return {
    /** The server decides the price. The same purchase again gives the same order. */
    async createOrder(storeItemId: string, quantity: number): Promise<{ checkoutUrl: string; paymentOrderId: string }> {
      const response = await client.post<Unverified<{ checkoutUrl: string; paymentOrderId: string }>>(
        "/players/items/purchase/real-money",
        { body: { items: [{ quantity, storeItemId }] } },
      );
      const checkoutUrl = readCheckoutUrl(response?.checkoutUrl);

      if (!checkoutUrl || typeof response?.paymentOrderId !== "string") {
        throw new Error("The API answered without the page of the payment");
      }

      return { checkoutUrl, paymentOrderId: response.paymentOrderId };
    },

    async getOrder(paymentOrderId: string, signal?: AbortSignal): Promise<PaymentOrder> {
      return readPaymentOrder(await client.get(`/payments/orders/${encodeURIComponent(paymentOrderId)}`, { signal }));
    },

    /** Asks the server to check the payment now, without waiting for the message of the provider. */
    async confirmPayment(
      { invoiceSlug, paymentOrderId, transactionNsu }: PaymentReturn,
      signal?: AbortSignal,
    ): Promise<PaymentOrder> {
      return readPaymentOrder(
        await client.post(`/payments/orders/${encodeURIComponent(paymentOrderId)}/confirm`, {
          body: { invoiceSlug, transactionNsu },
          signal,
        }),
      );
    },

    async cancelOrder(paymentOrderId: string): Promise<void> {
      await client.post(`/payments/orders/${encodeURIComponent(paymentOrderId)}/cancel`);
    },
  };
}

export type PaymentsApi = ReturnType<typeof createPaymentsApi>;

export const paymentsApi = createPaymentsApi(apiClient);
