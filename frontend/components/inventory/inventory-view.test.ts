import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";
import {
  getInventoryLoadFailure,
  getVipUsedFeedback,
  getVipUseErrorFeedback,
  toInventoryItems,
} from "./inventory-view.ts";

test("maps the items of the API to the ones of the screen", () => {
  const vipItem = { id: "vip-id", name: "VIP 7 dias", quantity: 2, type: "vip" } as const;
  const avatarItem = { id: "avatar-id", name: "Chuteira", quantity: 1, type: "avatar_item" } as const;

  assert.deepEqual(
    toInventoryItems([{ ...vipItem, durationSeconds: 604_800 }, { ...avatarItem, durationSeconds: null }]),
    [{ ...vipItem, durationSeconds: 604_800 }, { ...avatarItem, durationSeconds: undefined }],
  );
});

test("tells why the inventory could not be loaded", () => {
  const cases: [unknown, string, RegExp][] = [
    [new ApiError({ serverMessage: "Unauthorized", status: 401 }), "sessionExpired", /sessão terminou/],
    [new ApiError({ serverMessage: "Player not found.", status: 404 }), "withoutPlayer", /jogador/],
    [new ApiError({ serverMessage: "Route GET:/players/items not found", status: 404 }), "failed", /carregar/],
    [new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }), "failed", /servidor/],
    [new ApiError({ serverMessage: "Unexpected error", status: 500 }), "failed", /carregar/],
    [new Error("The API answered without the list of items"), "failed", /carregar/],
  ];

  for (const [error, reason, message] of cases) {
    const failure = getInventoryLoadFailure(error);

    assert.equal(failure.reason, reason);
    assert.match(failure.message, message);
  }
});

test("tells when the VIP ends, if it is known", () => {
  assert.deepEqual(getVipUsedFeedback(null), { text: "VIP ativado!", tone: "success" });
  assert.match(getVipUsedFeedback(new Date(2027, 0, 5, 9, 30)).text, /05\/01\/2027.*09:30/);
});

test("maps the errors of using a VIP, and never shows the text of the server", () => {
  const cases: [unknown, RegExp][] = [
    [new ApiError({ serverMessage: "Player does not have enough VIP item quantity.", status: 400 }), /não tem mais/],
    [new ApiError({ serverMessage: "Store item not found.", status: 404 }), /não pode ser usado/],
    [new ApiError({ serverMessage: "Player not found.", status: 404 }), /jogador/],
    [new ApiError({ serverMessage: "Unauthorized", status: 401 }), /sessão terminou/],
    [new ApiError({ serverMessage: "Unexpected error", status: 500 }), /Confira seus itens/],
    [new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }), /Confira seus itens/],
    [new TypeError("unexpected"), /Confira seus itens/],
  ];

  for (const [error, text] of cases) {
    const feedback = getVipUseErrorFeedback(error);

    assert.equal(feedback.tone, "error");
    assert.match(feedback.text, text);
  }
});
