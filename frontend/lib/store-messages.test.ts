import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getPurchasedFeedback, getPurchaseErrorFeedback } from "./store-messages.ts";

test("tells what was bought", () => {
  assert.deepEqual(getPurchasedFeedback("Passe de transferência", 2), {
    text: "Compra feita! Passe de transferência x2 já está no seu inventário.",
    tone: "success",
  });
});

test("explains the errors of a purchase, and never shows the text of the server", () => {
  const cases: [unknown, RegExp][] = [
    [new ApiError({ serverMessage: "Player does not have enough coins.", status: 402 }), /Moedas insuficientes/],
    [new ApiError({ serverMessage: "Store item is not available in store.", status: 400 }), /não está mais à venda/],
    [new ApiError({ serverMessage: "Store item not found.", status: 404 }), /não existe mais/],
    [new ApiError({ serverMessage: "Store item cannot be purchased with player coins.", status: 400 }), /por moedas/],
    [new ApiError({ serverMessage: "Unauthorized", status: 401 }), /sessão terminou/],
    [new ApiError({ serverMessage: "Forbidden", status: 403 }), /sessão terminou/],
    [new ApiError({ serverMessage: "Unexpected error", status: 500 }), /Não foi possível confirmar a compra/],
    [new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }), /Não foi possível confirmar a compra/],
    [new TypeError("unexpected"), /Não foi possível confirmar a compra/],
  ];

  for (const [error, text] of cases) {
    const feedback = getPurchaseErrorFeedback(error);

    assert.equal(feedback.tone, "error");
    assert.match(feedback.text, text);
  }
});
