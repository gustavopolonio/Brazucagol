/** The provider has no smaller payment than R$ 1,00. */
export const MIN_ORDER_AMOUNT_CENTS = 100;
export const MAX_ORDER_ITEMS = 10;
export const MAX_ORDER_ITEM_QUANTITY = 20;

/** How long an order waits for its payment. One that arrives later is only credited by an admin. */
export const PAYMENT_ORDER_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** Longer than the timeout of the provider: after it, whoever was creating the checkout has stopped. */
export const CHECKOUT_REQUEST_STALE_MS = 30_000;

/**
 * A payment that the provider did not confirm is checked again after 2, 4, 8... minutes, at most every 6 hours.
 * After the last check (about 24 hours) it waits for an admin.
 */
export const FIRST_PAYMENT_CHECK_DELAY_MS = 2 * 60_000;
export const MAX_PAYMENT_CHECK_DELAY_MS = 6 * 60 * 60_000;
export const MAX_PAYMENT_CHECKS = 11;

/** Of the payments that the webhooks can save for one order. Each one is asked to the provider many times. */
export const MAX_PAYMENTS_PER_ORDER = 10;

export const PAYMENT_WEBHOOK_MAX_BODY_BYTES = 32 * 1024;

export const PAYMENT_RATE_LIMITS = {
  /** By IP. The provider can send the webhooks of many players from one address. */
  payment_webhook: { maxRequests: 300, windowMs: 60_000 },
  /** By player. */
  payment_order_creation: { maxRequests: 10, windowMs: 10 * 60_000 },
  /** By player. */
  payment_order_confirmation: { maxRequests: 20, windowMs: 60_000 },
} as const;
