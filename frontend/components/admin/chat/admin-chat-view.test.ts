import assert from "node:assert/strict";
import { test } from "node:test";

import { getMutedText, getUnmutedText, parseId } from "./admin-chat-view.ts";

const PLAYER_ID = "0b6f1f0e-3f5a-4c39-9d8e-0d6c1a2b3c4d";

test("reads an id with spaces around it or in capital letters", () => {
  assert.equal(parseId(` ${PLAYER_ID.toUpperCase()}\n`), PLAYER_ID);
});

test("refuses what the server would refuse", () => {
  for (const text of ["", "Canhotinha10", PLAYER_ID.slice(1), `${PLAYER_ID}0`, "../players/me", PLAYER_ID.replace("-4", "-9")]) {
    assert.equal(parseId(text), null);
  }
});

test("says until when the player is muted, in Brasília time", () => {
  assert.equal(
    getMutedText({ id: PLAYER_ID, name: "Canhotinha10" }, new Date("2026-12-29T01:30:00.000Z")),
    "Pronto: Canhotinha10 não pode escrever no chat até 28/12/2026, 22:30 (Brasília).",
  );
  assert.equal(
    getMutedText({ id: PLAYER_ID, name: null }, null),
    `Pronto: o jogador ${PLAYER_ID} não pode escrever no chat.`,
  );
});

test("says that the player can write again", () => {
  assert.equal(getUnmutedText({ id: PLAYER_ID, name: "Canhotinha10" }), "Pronto: Canhotinha10 pode escrever no chat.");
});
