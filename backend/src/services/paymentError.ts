export type PaymentErrorCode =
  | "invalid_cart"
  | "store_item_not_for_sale"
  | "amount_below_minimum"
  | "invalid_webhook_token"
  | "player_not_found"
  | "store_item_not_found"
  | "payment_order_not_found"
  | "payment_transaction_not_found"
  | "checkout_in_progress"
  | "payment_order_not_open"
  | "payment_order_not_paid"
  | "payment_transaction_not_in_review"
  | "too_many_payments"
  | "payment_not_confirmed"
  | "payment_refused"
  | "checkout_unavailable"
  | "payment_provider_unavailable";

const HTTP_STATUS_BY_CODE: Record<PaymentErrorCode, number> = {
  invalid_cart: 400,
  store_item_not_for_sale: 400,
  amount_below_minimum: 400,
  invalid_webhook_token: 401,
  player_not_found: 404,
  store_item_not_found: 404,
  payment_order_not_found: 404,
  payment_transaction_not_found: 404,
  checkout_in_progress: 409,
  payment_order_not_open: 409,
  payment_order_not_paid: 409,
  payment_transaction_not_in_review: 409,
  too_many_payments: 429,
  // The provider recommends 400 for the errors of a webhook, and sends it again
  payment_not_confirmed: 400,
  payment_refused: 400,
  checkout_unavailable: 502,
  payment_provider_unavailable: 503,
};

// An expected refusal. Its message is safe to show, unlike the ones of the database. What only the logs should have
// goes in the cause.
export class PaymentError extends Error {
  readonly code: PaymentErrorCode;
  readonly statusCode: number;

  constructor(code: PaymentErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PaymentError";
    this.code = code;
    this.statusCode = HTTP_STATUS_BY_CODE[code];
  }
}
