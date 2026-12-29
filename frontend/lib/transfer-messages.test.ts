import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getTransferErrorFeedback, getTransferredFeedback, type TransferAction } from "./transfer-messages.ts";

test("explains the errors of each action", () => {
  const cases: [TransferAction, string, RegExp][] = [
    ["switchClub", "Player does not have enough transfer pass items.", /Você não tem mais Passes/],
    ["switchClub", "Player already has a scheduled transfer.", /já tem uma transferência marcada/],
    ["switchClub", "Destination club not found.", /não existe mais/],
    ["accept", "Transfer proposal is expired.", /prazo desta proposta acabou/],
    ["accept", "Transfer proposal is already resolved.", /não está mais aberta/],
    ["accept", "Target player already has a scheduled transfer.", /^Você já tem/],
    ["create", "Target player already has a scheduled transfer.", /^Este jogador já vai/],
    ["create", "Club does not have enough transfer pass items.", /O seu clube não tem mais Passes/],
    ["create", "Club already has a pending transfer proposal for this player.", /já tem uma proposta aberta/],
    ["create", "Actor does not have permission to propose transfers.", /Só o presidente/],
    ["deny", "Transfer proposal is already resolved.", /não está mais aberta/],
    ["cancel", "Transfer proposal is already resolved.", /já foi respondida/],
  ];

  for (const [action, serverMessage, text] of cases) {
    const feedback = getTransferErrorFeedback(action, new ApiError({ serverMessage, status: 400 }));

    assert.equal(feedback.tone, "error");
    assert.match(feedback.text, text);
  }
});

test("never shows the text of the server, and does not say that an unknown result failed", () => {
  const actions: TransferAction[] = ["accept", "cancel", "create", "deny", "switchClub"];
  const errors = [
    new ApiError({ serverMessage: "Unexpected error", status: 500 }),
    new ApiError({ serverMessage: "constructor", status: 400 }),
    new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }),
    new TypeError("unexpected"),
  ];

  for (const action of actions) {
    for (const error of errors) {
      assert.match(getTransferErrorFeedback(action, error).text, /^Não foi possível confirmar/);
    }

    assert.match(
      getTransferErrorFeedback(action, new ApiError({ serverMessage: "Unauthorized", status: 401 })).text,
      /sessão terminou/,
    );
  }
});

test("tells when the player moves", () => {
  assert.match(getTransferredFeedback("Aurora", false).text, /Seu clube agora é Aurora/);
  assert.match(getTransferredFeedback("Aurora", true).text, /para Aurora marcada! .* até a rodada terminar/);
  assert.match(getTransferredFeedback("Aurora", null).text, /Transferência para Aurora confirmada/);
});
