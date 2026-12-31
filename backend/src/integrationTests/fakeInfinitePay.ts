import "@/integrationTests/setup";
import { mock } from "node:test";
import { env } from "@/env";

interface CheckoutLinkRequest {
  handle: string;
  order_nsu: string;
  redirect_url: string;
  webhook_url: string;
  customer: { name: string; email: string };
  items: Array<{ quantity: number; price: number; description: string }>;
  options?: Record<string, unknown>;
}

interface FakePayment {
  orderNsu: string;
  transactionNsu: string;
  invoiceSlug: string;
  amountCents: number;
  paidAmountCents: number;
}

type FakeFailure = "timeout" | "network" | "status_500" | "invalid_json" | "invalid_answer";

/** Answers like https://www.infinitepay.io/checkout-documentacao. No request leaves the process. */
export class FakeInfinitePay {
  linkRequests: CheckoutLinkRequest[] = [];
  apiKeys: Array<string | null> = [];
  checksCount = 0;
  failure: FakeFailure | null = null;
  /** What happens while the provider checks the next payment. */
  duringNextCheck: (() => Promise<unknown>) | null = null;
  private readonly payments = new Map<string, FakePayment>();

  constructor() {
    mock.method(globalThis, "fetch", (input: URL, init: RequestInit) => this.answer(input, init));
  }

  /** The buyer pays the link of an order. Returns the body of the webhook. */
  pay(payment: Omit<FakePayment, "paidAmountCents"> & { paidAmountCents?: number }) {
    const { orderNsu, transactionNsu, invoiceSlug, amountCents } = payment;
    const paidAmountCents = payment.paidAmountCents ?? amountCents;
    this.payments.set(transactionNsu, { ...payment, paidAmountCents });

    return {
      invoice_slug: invoiceSlug,
      amount: amountCents,
      paid_amount: paidAmountCents,
      installments: 1,
      capture_method: "pix",
      transaction_nsu: transactionNsu,
      order_nsu: orderNsu,
      receipt_url: `https://receipts.throwaway.test/${transactionNsu}`,
      items: [{ quantity: 1, price: amountCents, description: "Item" }],
    };
  }

  private async answer(input: URL, init: RequestInit): Promise<Response> {
    const path = input.href.replace(env.INFINITEPAY_API_BASE_URL, "");
    const body = JSON.parse(String(init.body));
    this.apiKeys.push(new Headers(init.headers).get("x-api-key"));

    if (path === "/links") {
      this.linkRequests.push(body);
    } else if (path === "/payment_check") {
      this.checksCount += 1;
      const duringCheck = this.duringNextCheck;
      this.duringNextCheck = null;
      await duringCheck?.();
    } else {
      throw new Error(`Unexpected request: ${path}`);
    }

    switch (this.failure) {
      case "timeout":
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      case "network":
        throw new TypeError("fetch failed");
      case "status_500":
        return Response.json({ error: "internal_error", echo: body }, { status: 500 });
      case "invalid_json":
        return new Response(`<html>${JSON.stringify(body)}</html>`);
      case "invalid_answer":
        return Response.json({
          url: "javascript:alert(1)",
          success: true,
          paid: "true",
          amount: 499,
        });
      default:
        return Response.json(path === "/links" ? this.createLink(body) : this.checkPayment(body));
    }
  }

  private createLink({ order_nsu: orderNsu }: CheckoutLinkRequest) {
    return { url: `https://checkout.throwaway.test/${orderNsu}/${this.linkRequests.length}` };
  }

  private checkPayment(check: Record<string, string>) {
    const payment = this.payments.get(check.transaction_nsu);

    if (
      check.handle !== env.INFINITEPAY_HANDLE ||
      payment?.orderNsu !== check.order_nsu ||
      payment.invoiceSlug !== check.slug
    ) {
      return { success: false };
    }

    return {
      success: true,
      paid: true,
      amount: payment.amountCents,
      paid_amount: payment.paidAmountCents,
      installments: 1,
      capture_method: "pix",
    };
  }
}
