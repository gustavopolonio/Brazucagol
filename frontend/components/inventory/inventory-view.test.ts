import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";
import {
  getActiveVipLimitText,
  getChosenVipNotice,
  getInventoryLoadFailure,
  getVipUsedFeedback,
  getVipUseErrorFeedback,
  toInventoryItems,
} from "./inventory-view.ts";

test("maps the items of the API to the ones of the screen", () => {
  const lots = [{ expiresAt: null, expiryType: "never" as const, quantity: 1 }];
  const vipItem = { id: "vip-id", lots, name: "VIP 7 dias", quantity: 2, type: "vip" } as const;
  const avatarItem = { id: "avatar-id", lots, name: "Chuteira", quantity: 1, type: "avatar_item" } as const;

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
    [new ApiError({ serverMessage: "Player does not have enough VIP item quantity.", status: 400 }), /não tem mais.*venceu/],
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

test("tells how much VIP still fits when the server refuses one because of the limit", () => {
  function getRefusalText(response: object): string {
    const { text, tone } = getVipUseErrorFeedback(
      new ApiError({
        responseBody: { error: "active_vip_limit_exceeded", maxActiveVipSeconds: 21 * 86_400, ...response },
        serverMessage: "The activation would exceed the limit of active VIP time.",
        status: 409,
      }),
    );
    assert.equal(tone, "error");

    return text;
  }

  assert.equal(
    getRefusalText({ availableSeconds: 6 * 86_400 + 3 * 3600 + 59 }),
    "Você já tem VIP ativo demais: só dá para ativar mais 6 dias e 3 horas, até o limite de 21 dias de VIP ativo. " +
      "Nenhum VIP foi usado: escolha uma quantidade menor ou outro VIP.",
  );
  assert.match(getRefusalText({ availableSeconds: 86_400 + 60 }), /mais 1 dia,/);
  assert.match(getRefusalText({ availableSeconds: 2 * 3600 + 60 }), /mais 2 horas e 1 minuto,/);
  assert.match(getRefusalText({ availableSeconds: 0 }), /já está no limite de 21 dias/);
  // The limit of the server is the one that counts, even when it changes.
  assert.match(getRefusalText({ availableSeconds: 30, maxActiveVipSeconds: 10 * 86_400 }), /no limite de 10 dias/);
  // A quantity that is too much even without an active VIP.
  assert.match(getRefusalText({ availableSeconds: 21 * 86_400 }), /^Isso passa do limite de 21 dias/);
  assert.match(getRefusalText({ maxActiveVipSeconds: null }), /^Isso passa do limite de 21 dias/);
});

test("shows the active VIP time and how much still fits", () => {
  const currentDate = new Date("2026-12-30T12:00:00.000Z");
  const getText = (vipExpiresAt: string, isVipActive = true) =>
    getActiveVipLimitText({ isVipActive, vipExpiresAt: new Date(vipExpiresAt) }, currentDate);

  assert.equal(
    getText("2027-01-04T15:30:00.000Z"),
    "Tempo ativo: 5 dias e 3 horas. Ainda dá para ativar 15 dias e 20 horas, até o limite de 21 dias.",
  );
  assert.equal(getText("2027-01-20T12:00:00.000Z"), "Tempo ativo: 21 dias. Você já está no limite de 21 dias.");
  assert.equal(getText("2026-12-20T12:00:00.000Z", false), "Você pode ativar até 21 dias de VIP.");
  assert.equal(getActiveVipLimitText({ isVipActive: false, vipExpiresAt: null }, currentDate), "Você pode ativar até 21 dias de VIP.");
  assert.equal(getActiveVipLimitText(null, currentDate), "Você pode ter até 21 dias de VIP ativo.");
});

test("tells when a VIP expired while the player confirmed its use", () => {
  const chosenVip = { name: "VIP 7 dias", quantity: 3 };

  assert.equal(getChosenVipNotice(chosenVip, { quantity: 3 }), null);
  assert.equal(getChosenVipNotice(chosenVip, { quantity: 4 }), null);
  assert.match(getChosenVipNotice(chosenVip, { quantity: 2 }) ?? "", /Uma parte destes VIPs venceu/);
  assert.match(getChosenVipNotice(chosenVip, null) ?? "", /^VIP 7 dias: .*venceu/);
});
