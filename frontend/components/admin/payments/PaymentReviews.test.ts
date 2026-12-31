import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { AdminPaymentsApi, PaymentCodes, PaymentReview } from "../../../lib/admin-payments-api.ts";
import { ApiError } from "../../../lib/api-client.ts";
import { registerComponentLoader } from "../../../lib/component-test-loader.ts";
import type { ActionFeedback } from "../../../lib/transfer-messages.ts";
import type { AdminListState } from "../useAdminList.ts";

type TestGlobal = {
  testConfirmations: Record<string, { message: string; onConfirm: () => void }>;
  testListState: Partial<AdminListState<PaymentReview>>;
  testPaymentsApi: Partial<AdminPaymentsApi>;
  testRun: (actionId: string, action: () => Promise<ActionFeedback>) => void;
  testRunningActionId: string | null;
};

const testGlobal = globalThis as unknown as TestGlobal;

// The screen is the real one, without the requests and without the modal, which needs a browser.
registerComponentLoader({
  "@/components/admin/payments/admin-payments-data": `
    export const mockAdminPaymentsApi = {
      getReviews: () => {},
      reconcileOrder: (...values) => globalThis.testPaymentsApi.reconcileOrder(...values),
      resolveReview: (...values) => globalThis.testPaymentsApi.resolveReview(...values),
    };
  `,
  "@/components/admin/useAdminList": `
    export const useAdminList = () => ({
      hasMore: false,
      isLoadingMore: false,
      isOutdated: false,
      list: { items: [], status: "ready" },
      refresh: async () => {},
      reload: () => {},
      showMore: () => {},
      ...globalThis.testListState,
    });
  `,
  "@/components/session/useServerAction": `
    export const useServerAction = () => ({
      feedback: null,
      run: globalThis.testRun,
      runningActionId: globalThis.testRunningActionId,
    });
  `,
  "@/components/ui/ConfirmationModal": `
    export const ConfirmationModal = ({ confirmLabel, message, onConfirm }) => {
      globalThis.testConfirmations[confirmLabel] = { message, onConfirm };
      return null;
    };
  `,
});
const { CreditPaymentForm } = await import("./CreditPaymentForm.tsx");
const { PaymentReviews } = await import("./PaymentReviews.tsx");
const { useAdminPayments } = await import("./useAdminPayments.ts");

const REVIEW: PaymentReview = {
  amountCents: 1990,
  createdAt: "2026-12-29T01:30:00.000Z",
  id: "review-id",
  invoiceSlug: "slug",
  order: { amountCents: 1990, status: "expired" },
  paidAmountCents: 1990,
  paymentOrderId: "order-id",
  player: { id: "player-id", name: "Craque <b>" },
  reviewReason: "order_not_open",
  transactionNsu: "transaction",
};

let startedActions: Promise<ActionFeedback>[];

beforeEach(() => {
  startedActions = [];
  testGlobal.testConfirmations = {};
  testGlobal.testListState = {};
  testGlobal.testPaymentsApi = {};
  testGlobal.testRun = (_actionId, action) => startedActions.push(action());
  testGlobal.testRunningActionId = null;
});

function renderReviews(...items: PaymentReview[]): string {
  testGlobal.testListState = { ...testGlobal.testListState, list: { items, status: "ready" } };

  return renderToStaticMarkup(createElement(PaymentReviews));
}

/** The hook of the screen, whose actions can be called after the render. */
function renderActions(): ReturnType<typeof useAdminPayments> {
  const hookResults: ReturnType<typeof useAdminPayments>[] = [];

  function ActionsReader() {
    hookResults.push(useAdminPayments());

    return null;
  }

  renderToStaticMarkup(createElement(ActionsReader));

  return hookResults[0];
}

test("says that it is loading, empty, or that it failed", () => {
  assert.match(renderReviews(), /Nenhum pagamento em análise\./);

  testGlobal.testListState = { list: { status: "loading" } };
  assert.match(renderToStaticMarkup(createElement(PaymentReviews)), /Carregando\.\.\./);

  testGlobal.testListState = {
    list: { failure: { isSessionRefused: false, message: "Não foi possível carregar os pagamentos." }, status: "failed" },
  };
  assert.match(
    renderToStaticMarkup(createElement(PaymentReviews)),
    /Não foi possível carregar os pagamentos\..*Tentar novamente/,
  );
});

test("shows the reason, the player, the amount and the date, with the two actions", () => {
  const html = renderReviews(REVIEW);

  assert.match(html, /Pago depois que o pedido foi fechado.*Craque &lt;b&gt;.*R\$\s19,90.*28\/12\/2026, 22:30 \(Brasília\)/);
  assert.match(html, />Creditar<.*>Resolvido</);
  assert.match(html, /nunca depois de creditar/);
  assert.doesNotMatch(html, /disabled=""/);
});

test("offers more payments, or to try again when the list could not be updated", () => {
  testGlobal.testListState = { hasMore: true };
  assert.match(renderReviews(REVIEW), /Ver mais pagamentos/);

  testGlobal.testListState = { hasMore: true, isOutdated: true };
  assert.match(renderReviews(REVIEW), />Resolvido<.*Não foi possível atualizar os pagamentos\..*Tentar novamente/);
});

test("every button waits while a request runs", () => {
  testGlobal.testListState = { hasMore: true };
  testGlobal.testRunningActionId = "creditPayment:review-id";
  const html = renderReviews(REVIEW, { ...REVIEW, id: "other-id" });

  assert.equal(html.match(/<button/g)?.length, 5);
  assert.equal(html.match(/<button[^>]* disabled=""/g)?.length, 5);
});

test("a payment is resolved only after the confirmation, which warns about the credit", async () => {
  const resolvedIds: string[] = [];
  testGlobal.testPaymentsApi.resolveReview = async (reviewId) => void resolvedIds.push(reviewId);
  renderReviews(REVIEW);
  const { message, onConfirm } = testGlobal.testConfirmations["Marcar como resolvido"];

  assert.match(message, /Não use depois de creditar/);
  assert.deepEqual(resolvedIds, []);

  onConfirm();
  assert.equal((await startedActions[0]).tone, "success");
  assert.deepEqual(resolvedIds, ["review-id"]);
});

test("the form of the credit has the two codes of the payment, and confirms with them", () => {
  const confirmedCodes: PaymentCodes[] = [];
  const formProps = { onClose: () => {}, onConfirm: (codes: PaymentCodes) => confirmedCodes.push(codes), review: REVIEW };
  const html = renderToStaticMarkup(createElement(CreditPaymentForm, { ...formProps, isBusy: false }));

  assert.match(html, /transactionNsu<\/label><input[^>]* value="transaction".*invoiceSlug<\/label><input[^>]* value="slug"/);
  assert.deepEqual(confirmedCodes, []);

  testGlobal.testConfirmations["Creditar pagamento"].onConfirm();
  assert.deepEqual(confirmedCodes, [{ invoiceSlug: "slug", transactionNsu: "transaction" }]);

  const busyHtml = renderToStaticMarkup(createElement(CreditPaymentForm, { ...formProps, isBusy: true }));
  assert.equal(busyHtml.match(/<(button|input)[^>]* disabled=""/g)?.length, 4);
});

test("the form of the credit closes only when the payment was credited", async () => {
  let closedCount = 0;
  const { creditPayment } = renderActions();
  const requests: unknown[] = [];

  testGlobal.testPaymentsApi.reconcileOrder = async (...values) => {
    requests.push(values);

    return { outcome: "needs_review", reviewReason: "amount_mismatch" };
  };
  creditPayment(REVIEW, REVIEW, () => (closedCount += 1));
  assert.match((await startedActions[0]).text, /Nada foi creditado\. Valor diferente do pedido/);

  testGlobal.testPaymentsApi.reconcileOrder = async () => {
    throw new ApiError({ responseBody: { error: "payment_not_confirmed" }, serverMessage: null, status: 400 });
  };
  creditPayment(REVIEW, REVIEW, () => (closedCount += 1));
  assert.match((await startedActions[1]).text, /A InfinitePay não confirmou/);
  assert.equal(closedCount, 0);

  testGlobal.testPaymentsApi.reconcileOrder = async () => ({ isRepeated: false, outcome: "credited" });
  creditPayment(REVIEW, REVIEW, () => (closedCount += 1));
  assert.equal((await startedActions[2]).tone, "success");
  assert.equal(closedCount, 1);
  assert.deepEqual(requests, [["order-id", REVIEW]]);
});
