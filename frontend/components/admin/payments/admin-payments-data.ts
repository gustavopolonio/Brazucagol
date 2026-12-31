import type { AdminPaymentsApi, PaymentReview } from "@/lib/admin-payments-api";

/** The other payments are not credited by the server either. */
const CREDITABLE_REASONS = ["not_confirmed", "order_not_open"];

let mockReviews: PaymentReview[] = [
  {
    amountCents: 1990,
    createdAt: "2026-12-28T22:41:00.000Z",
    id: "mock-review-1",
    invoiceSlug: "exemplo-slug-1",
    order: { amountCents: 1990, status: "expired" },
    paidAmountCents: 1990,
    paymentOrderId: "mock-order-1",
    player: { id: "canhotinha10", name: "Canhotinha10" },
    reviewReason: "order_not_open",
    transactionNsu: "exemplo-transacao-1",
  },
  {
    amountCents: 4990,
    createdAt: "2026-12-29T13:05:00.000Z",
    id: "mock-review-2",
    invoiceSlug: "exemplo-slug-2",
    order: { amountCents: 4990, status: "paid" },
    paidAmountCents: 4990,
    paymentOrderId: "mock-order-2",
    player: { id: "zagueirao", name: "Zagueirão" },
    reviewReason: "duplicate_payment",
    transactionNsu: "exemplo-transacao-2",
  },
  {
    amountCents: null,
    createdAt: "2026-12-30T01:20:00.000Z",
    id: "mock-review-3",
    invoiceSlug: "exemplo-slug-3",
    order: { amountCents: 990, status: "expired" },
    paidAmountCents: null,
    paymentOrderId: "mock-order-3",
    player: { id: "sem-clube", name: "Craque sem clube" },
    reviewReason: "not_confirmed",
    transactionNsu: "exemplo-transacao-3",
  },
];

/** Keeps the changes only until the page is reloaded. */
export const mockAdminPaymentsApi: AdminPaymentsApi = {
  getReviews: async (count) => ({ hasMore: mockReviews.length > count, items: mockReviews.slice(0, count) }),
  async reconcileOrder(paymentOrderId, { transactionNsu }) {
    const review = mockReviews.find((mockReview) => mockReview.paymentOrderId === paymentOrderId);

    if (review?.reviewReason && !CREDITABLE_REASONS.includes(review.reviewReason)) {
      return { outcome: "needs_review", reviewReason: review.reviewReason };
    }

    mockReviews = mockReviews.filter((mockReview) => mockReview.transactionNsu !== transactionNsu);

    return { isRepeated: false, outcome: "credited" };
  },
  async resolveReview(paymentTransactionId) {
    mockReviews = mockReviews.filter(({ id }) => id !== paymentTransactionId);
  },
};
