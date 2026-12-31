import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { ADMIN_SHARE_CLAIM_REFUSAL_TEXTS, getAdminShareClaimErrorFeedback } from "./admin-share-claim-messages.ts";
import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getShareClaimErrorFeedback, SHARE_CLAIM_REFUSAL_TEXTS } from "./share-claim-messages.ts";

function createError(status: number, code = "ServerError"): ApiError {
  return new ApiError({ responseBody: { error: code, message: "Internal detail" }, serverMessage: "Internal detail", status });
}

function getPlayerText(error: unknown): string {
  const { text, tone } = getShareClaimErrorFeedback(error);
  assert.equal(tone, "error");
  assert.doesNotMatch(text, /Internal detail/);

  return text;
}

test("every refusal of the backend has a text for the player or for the admin", () => {
  const source = readFileSync(new URL("../../backend/src/services/shareClaimError.ts", import.meta.url), "utf8");
  const backendCodes = Array.from(source.matchAll(/^ {2}(\w+): \{/gm), ([, code]) => code);
  const codesWithText = [
    ...Object.keys(SHARE_CLAIM_REFUSAL_TEXTS),
    ...Object.keys(ADMIN_SHARE_CLAIM_REFUSAL_TEXTS),
    // The text of a 404 of the administration.
    "share_claim_not_found",
  ];

  assert.ok(backendCodes.length >= 8);
  assert.deepEqual(codesWithText.sort(), backendCodes.sort());
});

test("tells the player why the claim was refused", () => {
  assert.match(getPlayerText(createError(409, "instagram_handle_in_use")), /outro jogador/);
  assert.match(getPlayerText(createError(409, "share_claim_already_pending")), /já enviou/);
  assert.match(getPlayerText(createError(409, "share_claim_already_approved")), /já ganhou/);
  assert.match(getPlayerText(createError(400)), /Confira o que você escreveu/);
  assert.match(getPlayerText(createError(401)), /sessão terminou/);
  assert.match(getPlayerText(createError(403)), /não pode enviar/);
});

test("without a clear answer, does not say that the claim was not sent", () => {
  for (const error of [createError(NO_RESPONSE_STATUS), createError(500), createError(409, "toString")]) {
    assert.match(getPlayerText(error), /Não foi possível confirmar o envio/);
  }

  assert.match(getPlayerText(new Error("Unexpected")), /Tente novamente/);
});

test("tells the admin when nothing was given, and when it is not known", () => {
  const getText = (status: number, code?: string) =>
    getAdminShareClaimErrorFeedback("approveShareClaim", createError(status, code)).text;

  assert.match(getText(409, "share_reward_item_missing"), /nada foi entregue.*continua na lista/);
  assert.match(getText(409, "share_claim_player_deleted"), /só pode ser recusado/);
  assert.match(getText(409, "share_claim_not_pending"), /já foi conferido/);
  assert.match(getText(404, "share_claim_not_found"), /não existe mais/);
  assert.match(getText(500), /o VIP nunca é entregue duas vezes/);
  assert.match(getAdminShareClaimErrorFeedback("rejectShareClaim", createError(500)).text, /foi recusado/);
});
