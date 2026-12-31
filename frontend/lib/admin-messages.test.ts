import assert from "node:assert/strict";
import { test } from "node:test";

import { getAdminErrorFeedback, type AdminAction } from "./admin-messages.ts";
import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";

const ACTIONS: AdminAction[] = [
  "approveShareClaim",
  "cancelSeasonStart",
  "createCup",
  "createLeague",
  "createSeason",
  "creditPayment",
  "deleteCup",
  "deleteLeague",
  "deleteMessage",
  "deleteNews",
  "deleteSeason",
  "editCup",
  "mute",
  "rejectShareClaim",
  "resolvePaymentReview",
  "rolloverSeason",
  "saveNews",
  "startSeason",
  "unmute",
];

function getText(action: AdminAction, status: number): string {
  return getAdminErrorFeedback(action, new ApiError({ serverMessage: "Internal detail", status })).text;
}

test("never shows the text of the server", () => {
  for (const action of ACTIONS) {
    for (const status of [NO_RESPONSE_STATUS, 200, 400, 401, 403, 404, 500]) {
      assert.doesNotMatch(getText(action, status), /Internal detail/);
    }
  }
});

test("only a 401 says that the session ended", () => {
  assert.match(getText("mute", 401), /sessão terminou/);
  assert.match(getText("mute", 403), /não tem permissão/);
});

test("each action says what was not found", () => {
  assert.match(getText("deleteMessage", 404), /mensagem não existe/);
  assert.match(getText("mute", 404), /jogador não existe/);
  assert.match(getText("saveNews", 404), /notícia foi apagada/);
});

test("without a clear answer, the post may have been saved", () => {
  for (const error of [new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }), new Error("Unexpected")]) {
    const feedback = getAdminErrorFeedback("saveNews", error);

    assert.equal(feedback.tone, "error");
    assert.match(feedback.text, /Confira a lista antes de tentar de novo/);
  }
});
