import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { PaymentAction } from "./admin-messages.ts";
import { getPaymentErrorFeedback, PAYMENT_REFUSAL_TEXTS } from "./admin-payment-messages.ts";
import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";

function getText(action: PaymentAction, status: number, code = "ServerError"): string {
  const { text, tone } = getPaymentErrorFeedback(
    action,
    new ApiError({ responseBody: { error: code, message: "Internal detail" }, serverMessage: "Internal detail", status }),
  );
  assert.equal(tone, "error");
  assert.doesNotMatch(text, /Internal detail|_/);

  return text;
}

test("each refusal of the server has its own text", () => {
  assert.match(getText("creditPayment", 400, "payment_not_confirmed"), /não confirmou.*nada foi creditado/);
  assert.match(getText("creditPayment", 503, "payment_provider_unavailable"), /não respondeu.*nada foi creditado/);
  assert.match(getText("creditPayment", 409, "payment_transaction_not_in_review"), /não pode mais ser creditado/);
  assert.match(getText("creditPayment", 404, "payment_order_not_found"), /pedido não existe/);
  assert.match(getText("resolvePaymentReview", 409, "payment_transaction_not_in_review"), /já foi creditado ou resolvido/);
  assert.match(getText("resolvePaymentReview", 404, "payment_transaction_not_found"), /pagamento não existe/);
});

test("the codes are the ones of the backend", () => {
  const source = readFileSync(new URL("../../backend/src/services/paymentError.ts", import.meta.url), "utf8");

  for (const code of Object.values(PAYMENT_REFUSAL_TEXTS).flatMap((refusalTexts) => Object.keys(refusalTexts))) {
    assert.match(source, new RegExp(`^ {2}${code}: \\d+,$`, "m"), code);
  }
});

test("says when the session ended or is not of an admin", () => {
  assert.match(getText("creditPayment", 401), /sessão terminou/);
  assert.match(getText("resolvePaymentReview", 403), /não tem permissão/);
});

test("without a clear answer, does not say that nothing was credited", () => {
  for (const status of [NO_RESPONSE_STATUS, 500]) {
    assert.match(getText("creditPayment", status), /Não foi possível confirmar se o pagamento foi creditado/);
    assert.match(getText("resolvePaymentReview", status), /Confira a lista antes de tentar de novo/);
  }
});
