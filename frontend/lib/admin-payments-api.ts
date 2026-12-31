import { getFirstEntries } from "./admin-list-api.ts";
import { apiClient, type createApiClient } from "./api-client.ts";
import { isDateText, type Unverified } from "./game-data-api.ts";
import type { ListStart } from "./growing-list.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

/** One payment of `GET /admin/payments/reviews`: nothing was credited for it, and a person has to look at it. */
export type PaymentReview = {
  /** What the link charged, or `null` when the provider did not confirm the payment. */
  amountCents: number | null;
  createdAt: string;
  id: string;
  invoiceSlug: string;
  order: { amountCents: number; status: string };
  /** What the player paid, or `null` when the provider did not confirm the payment. */
  paidAmountCents: number | null;
  paymentOrderId: string;
  player: { id: string; name: string };
  /** One of `payment_review_reason` in the backend. A new one must not hide the payment, so any text is accepted. */
  reviewReason: string | null;
  transactionNsu: string;
};

/** Where the provider has the payment. */
export type PaymentCodes = Pick<PaymentReview, "invoiceSlug" | "transactionNsu">;

/** A 200 does not mean that it was credited: the payment can still need a person. */
export type PaymentReconciliation =
  | { isRepeated: boolean; outcome: "credited" }
  | { outcome: "needs_review"; reviewReason: string | null };

function isCentsOrNull(value: unknown): value is number | null {
  return value === null || Number.isInteger(value);
}

function isPaymentReview(value: unknown): value is PaymentReview {
  const review = value as Unverified<PaymentReview>;
  const order = review?.order as Unverified<PaymentReview["order"]>;
  const player = review?.player as Unverified<PaymentReview["player"]>;

  return (
    typeof review?.id === "string" &&
    typeof review.paymentOrderId === "string" &&
    typeof review.transactionNsu === "string" &&
    typeof review.invoiceSlug === "string" &&
    (review.reviewReason === null || typeof review.reviewReason === "string") &&
    isCentsOrNull(review.amountCents) &&
    isCentsOrNull(review.paidAmountCents) &&
    isDateText(review.createdAt) &&
    Number.isInteger(order?.amountCents) &&
    typeof order?.status === "string" &&
    typeof player?.id === "string" &&
    typeof player.name === "string"
  );
}

/** Only for an admin: the API answers 403 to anyone else. */
export function createAdminPaymentsApi(client: ApiClient) {
  return {
    /** The first `count` payments that wait for a person, from the oldest one. */
    getReviews(count: number, signal?: AbortSignal): Promise<ListStart<PaymentReview>> {
      return getFirstEntries(client, "/admin/payments/reviews", "reviews", isPaymentReview, count, { signal });
    },

    /** Credits the order if the provider confirms the payment. It is safe to repeat. */
    async reconcileOrder(
      paymentOrderId: string,
      { invoiceSlug, transactionNsu }: PaymentCodes,
    ): Promise<PaymentReconciliation> {
      const response = await client.post<Unverified<{ isRepeated: boolean; outcome: string; reviewReason: string }>>(
        `/admin/payments/orders/${encodeURIComponent(paymentOrderId)}/reconcile`,
        { body: { confirm: true, invoiceSlug, transactionNsu } },
      );

      switch (response?.outcome) {
      case "credited":
        return { isRepeated: response.isRepeated === true, outcome: "credited" };

      case "needs_review":
        return {
          outcome: "needs_review",
          reviewReason: typeof response.reviewReason === "string" ? response.reviewReason : null,
        };

      default:
        throw new Error("The API answered without the result of the payment");
      }
    },

    /** Only takes the payment out of the list: nothing is credited nor refunded. */
    async resolveReview(paymentTransactionId: string): Promise<void> {
      await client.post(`/admin/payments/reviews/${encodeURIComponent(paymentTransactionId)}/resolve`, {
        body: { confirm: true },
      });
    },
  };
}

export type AdminPaymentsApi = ReturnType<typeof createAdminPaymentsApi>;

export const adminPaymentsApi = createAdminPaymentsApi(apiClient);
