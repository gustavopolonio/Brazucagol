import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getAvatarErrorFeedback, type AvatarAction } from "./avatar-messages.ts";

const ACTIONS: AvatarAction[] = ["changeBackground", "create", "delete", "equip", "save"];

function getText(action: AvatarAction, status: number, serverMessage: string | null = null): string {
  return getAvatarErrorFeedback(action, new ApiError({ serverMessage, status })).text;
}

test("explains the refusals that the player can solve", () => {
  assert.match(getText("create", 409, "Saved avatars limit reached."), /limite de avatares salvos/);
  assert.match(getText("create", 409, "Saved avatar name already used."), /já tem um avatar salvo com este nome/);
  assert.match(getText("create", 400, "Invalid request data"), /não aceitou este nome ou este visual/);
  assert.match(getText("equip", 404, "Saved avatar not found."), /não existe mais/);
  assert.match(getText("save", 400, "Invalid request data"), /não aceitou este visual/);
  assert.match(getText("changeBackground", 400, "Invalid request data"), /não aceitou este fundo/);
});

test("asks to try again when the session was refused or the server did not answer", () => {
  for (const action of ACTIONS) {
    assert.match(getText(action, 401), /confirmar a sua sessão/);
    assert.match(getText(action, 403), /confirmar a sua sessão/);
    assert.match(getText(action, NO_RESPONSE_STATUS), /falar com o servidor/);
  }
});

test("a failed save always says that the changes are still there", () => {
  for (const error of [
    new ApiError({ serverMessage: null, status: 400 }),
    new ApiError({ serverMessage: null, status: 401 }),
    new ApiError({ serverMessage: null, status: 500 }),
    new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }),
    new DOMException("timeout", "TimeoutError"),
  ]) {
    assert.match(getAvatarErrorFeedback("save", error).text, /As suas mudanças continuam aqui\.$/);
  }
});

test("never shows the message of the server", () => {
  for (const action of ACTIONS) {
    const { text, tone } = getAvatarErrorFeedback(action, new ApiError({ serverMessage: "Unexpected error", status: 500 }));
    assert.equal(tone, "error");
    assert.doesNotMatch(text, /Unexpected/);
  }
});
