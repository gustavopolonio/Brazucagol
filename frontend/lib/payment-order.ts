import { ApiError } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";
import type { PaymentOrder, PaymentReturn, PaymentsApi } from "./payments-api.ts";
import { isSessionRefusal } from "./session-refusal.ts";

const STORAGE_KEY = "brazucagol:payment-order";
const CHECK_INTERVAL_MILLISECONDS = 3_000;
/** About two minutes. The server keeps checking after that. */
const MAX_CHECKS = 40;

/** `slug` and the others are the names that the checkout uses. */
const RETURN_PARAMETERS = ["receipt_url", "order_nsu", "slug", "capture_method", "transaction_nsu"];

/** The purchase that the store shows. Without `paymentReturn`, the player did not come from the checkout. */
export type WatchedPayment = {
  paymentOrderId: string;
  paymentReturn: PaymentReturn | null;
};

export type PaymentOrderState =
  | { isChecking: boolean; order: PaymentOrder; status: "ready" }
  | { isSessionRefused: boolean; status: "failed" }
  | { status: "loading" }
  /** Of another account, or it does not exist. */
  | { status: "notFound" };

export function readPaymentReturn(currentUrl: string): PaymentReturn | null {
  const { searchParams } = new URL(currentUrl);
  const paymentOrderId = searchParams.get("order_nsu");
  const invoiceSlug = searchParams.get("slug");
  const transactionNsu = searchParams.get("transaction_nsu");

  return paymentOrderId && invoiceSlug && transactionNsu ? { invoiceSlug, paymentOrderId, transactionNsu } : null;
}

/** The same address, without what the checkout added. */
export function removePaymentReturn(currentUrl: string): string {
  const url = new URL(currentUrl);
  RETURN_PARAMETERS.forEach((parameterName) => url.searchParams.delete(parameterName));

  return url.href;
}

type PaymentStorage = Pick<Storage, "getItem" | "removeItem" | "setItem">;

/** Keeps the purchase for a reload of the page, and for a player who comes back without paying. */
export function rememberPayment(watchedPayment: WatchedPayment | null, getStorage: () => PaymentStorage): void {
  try {
    if (watchedPayment) {
      getStorage().setItem(STORAGE_KEY, JSON.stringify(watchedPayment));
    } else {
      getStorage().removeItem(STORAGE_KEY);
    }
  } catch {
    // Without storage, only the return from the checkout shows the purchase.
  }
}

function isPaymentReturn(value: unknown): value is PaymentReturn {
  const paymentReturn = value as Unverified<PaymentReturn>;

  return (
    typeof paymentReturn?.paymentOrderId === "string" &&
    typeof paymentReturn.invoiceSlug === "string" &&
    typeof paymentReturn.transactionNsu === "string"
  );
}

export function findWatchedPayment(currentUrl: string, getStorage: () => PaymentStorage): WatchedPayment | null {
  const paymentReturn = readPaymentReturn(currentUrl);

  if (paymentReturn) {
    return { paymentOrderId: paymentReturn.paymentOrderId, paymentReturn };
  }

  try {
    const stored = JSON.parse(getStorage().getItem(STORAGE_KEY) ?? "null") as Unverified<WatchedPayment>;

    return typeof stored?.paymentOrderId === "string"
      ? {
        paymentOrderId: stored.paymentOrderId,
        paymentReturn: isPaymentReturn(stored.paymentReturn) ? stored.paymentReturn : null,
      }
      : null;
  } catch {
    return null;
  }
}

type WatchPaymentOrderOptions = {
  api: Pick<PaymentsApi, "confirmPayment" | "getOrder">;
  onChange: (state: PaymentOrderState) => void;
  signal: AbortSignal;
  wait?: (milliseconds: number) => Promise<void>;
  watchedPayment: WatchedPayment;
};

/**
 * Loads the purchase. After the return from the checkout it asks the server to confirm the payment, and checks until it
 * is not pending or the time ends. It never rejects.
 */
export async function watchPaymentOrder({
  api,
  onChange,
  signal,
  wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  watchedPayment: { paymentOrderId, paymentReturn },
}: WatchPaymentOrderOptions): Promise<void> {
  let lastOrder: PaymentOrder | null = null;

  async function loadOrder(isFirstCheck: boolean): Promise<PaymentOrder> {
    if (paymentReturn && isFirstCheck) {
      try {
        return await api.confirmPayment(paymentReturn, signal);
      } catch {
        // The provider may only be late. The order says what the server knows.
      }
    }

    return api.getOrder(paymentOrderId, signal);
  }

  for (let check = 1; check <= MAX_CHECKS; check += 1) {
    try {
      lastOrder = await loadOrder(check === 1);
    } catch (error) {
      if (signal.aborted) {
        return;
      }

      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
        onChange({ status: "notFound" });
        return;
      }

      if (!lastOrder || isSessionRefusal(error)) {
        onChange({ isSessionRefused: isSessionRefusal(error), status: "failed" });
        return;
      }
      // One check that failed does not hide the purchase that is on the screen.
    }

    if (signal.aborted) {
      return;
    }

    const isChecking =
      paymentReturn !== null &&
      lastOrder.status === "pending" &&
      !lastOrder.isPaymentInReview &&
      check < MAX_CHECKS;
    onChange({ isChecking, order: lastOrder, status: "ready" });

    if (!isChecking) {
      return;
    }

    await wait(CHECK_INTERVAL_MILLISECONDS);

    if (signal.aborted) {
      return;
    }
  }
}
