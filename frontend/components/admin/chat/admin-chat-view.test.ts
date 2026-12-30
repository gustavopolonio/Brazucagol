import assert from "node:assert/strict";
import { test } from "node:test";

import type { ActiveChatMute, AdminChatMessage } from "@/lib/admin-chat-api";

import {
  getMessageDetailsText,
  getMutedText,
  getMuteTexts,
  getUnmutedText,
  toSingleLineText,
} from "./admin-chat-view.ts";

const PLAYER = { id: "player-id", name: "Canhotinha10" };

test("takes away what the server refuses in a search and in a reason", () => {
  assert.equal(toSingleLineText("  Propaganda\t no\r\nchat \u0000"), "Propaganda  no chat");
  assert.equal(toSingleLineText(" \t\n "), "");
  assert.equal(toSingleLineText("100% \\_ ção"), "100% \\_ ção");
});

test("says until when the player is muted, in Brasília time", () => {
  assert.equal(
    getMutedText(PLAYER, new Date("2026-12-29T01:30:00.000Z")),
    "Pronto: Canhotinha10 não pode escrever no chat até 28/12/2026, 22:30 (Brasília).",
  );
  assert.equal(getMutedText(PLAYER, null), "Pronto: Canhotinha10 não pode escrever no chat.");
});

test("says that the player can write again", () => {
  assert.equal(getUnmutedText(PLAYER), "Pronto: Canhotinha10 pode escrever no chat.");
});

test("says until when, why and by whom a player is muted, and what is not known", () => {
  const chatMute: ActiveChatMute = {
    chatMutedBy: { name: "Moderadora" },
    chatMutedUntil: "2026-12-29T01:30:00.000Z",
    chatMuteReason: "Propaganda",
    player: PLAYER,
  };

  assert.deepEqual(getMuteTexts(chatMute), {
    mutedByText: "Silenciado por Moderadora",
    reasonText: "Motivo: Propaganda",
    untilText: "Até 28/12/2026, 22:30 (Brasília)",
  });
  assert.deepEqual(getMuteTexts({ ...chatMute, chatMutedBy: null, chatMuteReason: null }), {
    mutedByText: "Sem registro de quem silenciou",
    reasonText: "Sem motivo registrado",
    untilText: "Até 28/12/2026, 22:30 (Brasília)",
  });
});

test("says when a message was sent, and in the chat of which club", () => {
  const message: AdminChatMessage = {
    body: "Oi",
    club: null,
    createdAt: "2026-12-29T01:30:00.000Z",
    id: "message-id",
    isDeleted: false,
    scope: "global",
    sender: PLAYER,
  };

  assert.equal(getMessageDetailsText(message), "28/12/2026, 22:30");
  assert.equal(
    getMessageDetailsText({ ...message, club: { id: "club-id", name: "Bahia" }, scope: "club" }),
    "28/12/2026, 22:30 · Chat do Bahia",
  );
});
