import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { PaymentReview } from "../../../lib/admin-payments-api.ts";
import {
  getOrderStatusText,
  getPaymentCodeError,
  getReconciliationFeedback,
  getReviewDetails,
  getReviewReasonText,
} from "./admin-payments-view.ts";

const REVIEW: PaymentReview = {
  amountCents: 1990,
  createdAt: "2026-12-29T01:30:00.000Z",
  id: "review-id",
  invoiceSlug: "slug",
  order: { amountCents: 1990, status: "expired" },
  paidAmountCents: 2100,
  paymentOrderId: "order-id",
  player: { id: "player-id", name: "Canhotinha10" },
  reviewReason: "order_not_open",
  transactionNsu: "transaction",
};

/** Read from the source of the backend, so that a new value cannot be forgotten here. */
function readBackendEnum(name: string): string[] {
  const source = readFileSync(new URL("../../../../backend/src/db/schema.ts", import.meta.url), "utf8");
  const values = source.split(`pgEnum("${name}", [`)[1].split("]")[0];

  return Array.from(values.matchAll(/"(\w+)"/g), ([, value]) => value);
}

function getDetailsText(review: PaymentReview): string {
  return getReviewDetails(review).map(({ label, value }) => `${label}: ${value}`).join("; ").replaceAll("\u00a0", " ");
}

test("every reason and every status of the backend has a text", () => {
  const reasons = readBackendEnum("payment_review_reason");
  const statuses = readBackendEnum("payment_order_status");
  assert.ok(reasons.length >= 6 && statuses.length >= 7);

  for (const reason of reasons) {
    assert.notEqual(getReviewReasonText(reason).title, "Motivo desconhecido", reason);
  }

  for (const status of statuses) {
    assert.notEqual(getOrderStatusText(status), "Situação desconhecida", status);
  }

  assert.equal(getReviewReasonText("toString").title, "Motivo desconhecido");
  assert.equal(getReviewReasonText(null).title, "Motivo desconhecido");
});

test("shows the amounts in reais and the date in Brasília time", () => {
  const text = getDetailsText(REVIEW);

  assert.match(text, /Valor do pedido: R\$ 19,90; Valor pago: R\$ 21,00; Recebido em: 28\/12\/2026, 22:30 \(Brasília\)/);
  assert.match(text, /Situação do pedido: Expirado; transactionNsu: transaction; invoiceSlug: slug; Pedido: order-id/);
  assert.doesNotMatch(text, /Valor cobrado/);
});

test("shows what the link charged only when it is not the amount of the order", () => {
  assert.match(getDetailsText({ ...REVIEW, amountCents: 100 }), /Valor cobrado: R\$ 1,00/);
  assert.match(
    getDetailsText({ ...REVIEW, amountCents: null, paidAmountCents: null }),
    /Valor do pedido: R\$ 19,90; Valor pago: Ainda não confirmado/,
  );
});

test("refuses the codes that the server would refuse", () => {
  assert.equal(getPaymentCodeError(" abc-123_X/9 "), undefined);
  assert.match(getPaymentCodeError("  ") ?? "", /Preencha/);

  for (const code of ["abc 123", "código", "a".repeat(256)]) {
    assert.notEqual(getPaymentCodeError(code), undefined, code);
  }
});

test("only a credited payment is a success", () => {
  const credited = getReconciliationFeedback(REVIEW, REVIEW, { isRepeated: false, outcome: "credited" });
  assert.equal(credited.tone, "success");
  assert.match(credited.text, /Canhotinha10 recebeu os itens.*não use "Resolvido"/);

  const repeated = getReconciliationFeedback(REVIEW, REVIEW, { isRepeated: true, outcome: "credited" });
  assert.match(repeated.text, /já tinha sido creditado.*nada foi entregue de novo/);

  const refused = getReconciliationFeedback(REVIEW, REVIEW, { outcome: "needs_review", reviewReason: "duplicate_payment" });
  assert.equal(refused.tone, "error");
  assert.match(refused.text, /^Nada foi creditado\. Pagamento em dobro/);
});

test("says that the payment stays in the list when another one was credited", () => {
  const codes = { invoiceSlug: "slug", transactionNsu: "other" };

  assert.match(
    getReconciliationFeedback(REVIEW, codes, { isRepeated: false, outcome: "credited" }).text,
    /continua em análise/,
  );
});
