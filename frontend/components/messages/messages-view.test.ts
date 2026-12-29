import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";
import type { ChatMessage, ChatPlayer } from "../../lib/chat-api.ts";
import { formatLastMessageDate, formatLocalDateTime, getLocalDateValue } from "./message-dates.ts";
import {
  getChatFailureMessage,
  getClubChatThread,
  getPrivateChatThread,
  getSendFailure,
  isSameAuthor,
  toConversationThreads,
  toMessageItems,
} from "./messages-view.ts";

const PLAYER: ChatPlayer = {
  club: { logoUrl: "https://crests.test/club.png", name: "Aurora" },
  id: "other",
  isDeleted: false,
  name: "Lipe",
};
const OWN_PLAYER: ChatPlayer = { club: null, id: "own", isDeleted: false, name: "Eu" };
const DELETED_PLAYER: ChatPlayer = { club: null, id: "deleted", isDeleted: true, name: "Deleted player" };
const SENT_AT = new Date(2026, 4, 1, 9, 5);
const MESSAGE: ChatMessage = {
  body: "<img src=x onerror=alert(1)>",
  createdAt: SENT_AT.toISOString(),
  id: "message-1",
  scope: "global",
  sender: PLAYER,
};

function createApiError(status: number, responseBody: { error: string; mutedUntil?: string; retryAfterMs?: number }) {
  return new ApiError({ responseBody, serverMessage: responseBody.error, status });
}

test("shows the messages with the local time, and only the own private ones with a read mark", () => {
  const privateMessage = { ...MESSAGE, readAt: null, recipientPlayerId: "other", scope: "private" } as const;
  const [message, ownMessage, sentMessage, readMessage, receivedMessage, deletedPlayerMessage] = toMessageItems(
    [
      MESSAGE,
      { ...MESSAGE, sender: OWN_PLAYER },
      { ...privateMessage, sender: OWN_PLAYER },
      { ...privateMessage, readAt: MESSAGE.createdAt, sender: OWN_PLAYER },
      privateMessage,
      { ...MESSAGE, sender: DELETED_PLAYER },
    ],
    "own",
  );

  assert.deepEqual(message, {
    author: PLAYER,
    authorName: "Lipe",
    // As text: React escapes it.
    body: "<img src=x onerror=alert(1)>",
    id: "message-1",
    isOwn: false,
    isRead: undefined,
    sentAt: "09:05",
    sentAtDate: "2026-05-01",
  });
  assert.deepEqual([ownMessage.isOwn, ownMessage.isRead], [true, undefined]);
  assert.deepEqual([sentMessage.isRead, readMessage.isRead, receivedMessage.isRead], [false, true, undefined]);
  assert.equal(deletedPlayerMessage.authorName, "Jogador aposentado");
});

test("two deleted players are not the same author", () => {
  const [firstMessage, secondMessage] = toMessageItems(
    [
      { ...MESSAGE, sender: DELETED_PLAYER },
      { ...MESSAGE, sender: { ...DELETED_PLAYER, id: "deleted-2" } },
    ],
    "own",
  );

  assert.equal(isSameAuthor(firstMessage, firstMessage), true);
  assert.equal(isSameAuthor(firstMessage, secondMessage), false);
  // The mock data has only the name.
  assert.equal(isSameAuthor({ ...firstMessage, author: undefined }, { ...secondMessage, author: undefined }), true);
});

test("shows the conversations with the last message", () => {
  const lastMessage = { body: "Fechado!", createdAt: MESSAGE.createdAt, id: "message-1", senderPlayerId: "other" };
  const now = new Date(2026, 4, 1, 20);
  const [received, sent] = toConversationThreads(
    [
      { lastMessage, player: PLAYER, unreadCount: 2 },
      { lastMessage: { ...lastMessage, senderPlayerId: "own" }, player: DELETED_PLAYER, unreadCount: 0 },
    ],
    now,
  );

  assert.deepEqual(
    [received.id, received.title, received.subtitle, received.lastMessageAt, received.unreadCount, received.imageUrl],
    ["other", "Lipe", "Fechado!", "09:05", 2, "https://crests.test/club.png"],
  );
  assert.deepEqual([sent.title, sent.subtitle, sent.imageUrl], ["Jogador aposentado", "Você: Fechado!", undefined]);
  assert.equal(formatLastMessageDate(SENT_AT, new Date(2026, 4, 2)), "01/05");
});

test("only http(s) crests are loaded", () => {
  for (const logoUrl of ["javascript:alert(1)", "data:image/png;base64,AA", "/crest.png", null]) {
    assert.equal(getPrivateChatThread({ ...PLAYER, club: { logoUrl, name: "Aurora" } }).imageUrl, undefined);
    assert.equal(getClubChatThread({ club: { logoUrl, name: "Aurora" }, id: "own" }).imageUrl, undefined);
  }
});

test("the chat of the club has its name when it is known", () => {
  assert.equal(getClubChatThread({ club: PLAYER.club, id: "own" }).title, "Vestiário do Aurora");
  assert.equal(getClubChatThread(null).title, "Vestiário");
});

test("tells why a message was not sent, and never shows the text of the server", () => {
  const mutedUntil = new Date(2026, 4, 3, 14, 30);

  assert.deepEqual(getSendFailure(createApiError(429, { error: "rate_limited", retryAfterMs: 2_400 })), {
    message: "Você está enviando mensagens rápido demais. Aguarde 3 segundos.",
    retryAfterMilliseconds: 2_400,
  });
  assert.match(getSendFailure(createApiError(429, { error: "rate_limited", retryAfterMs: 900 })).message, /1 segundo\./);
  assert.match(getSendFailure(createApiError(429, { error: "rate_limited" })).message, /Aguarde um pouco/);
  assert.match(
    getSendFailure(createApiError(403, { error: "muted", mutedUntil: mutedUntil.toISOString() })).message,
    /silenciado .* até 03\/05\/2026 às 14:30\.$/,
  );
  assert.match(getSendFailure(createApiError(403, { error: "muted" })).message, /silenciado .* mensagens\.$/);
  assert.match(getSendFailure(createApiError(403, { error: "not_in_club" })).message, /nenhum clube/);
  assert.match(getSendFailure(createApiError(404, { error: "recipient_not_found" })).message, /não existe mais/);
  assert.match(getSendFailure(createApiError(400, { error: "ValidationError" })).message, /500 caracteres/);
  assert.match(getSendFailure(createApiError(401, { error: "Unauthorized" })).message, /sessão terminou/);
  assert.match(getSendFailure(createApiError(500, { error: "InternalServerError" })).message, /Não foi possível enviar/);

  for (const error of [new Error("Timeout"), new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS })]) {
    assert.match(getSendFailure(error).message, /pode não ter sido enviada/);
  }
});

test("tells why a chat did not load", () => {
  assert.match(getChatFailureMessage(createApiError(403, { error: "not_in_club" })), /nenhum clube/);
  assert.match(getChatFailureMessage(createApiError(404, { error: "recipient_not_found" })), /não existe mais/);
  assert.match(
    getChatFailureMessage(new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS })),
    /falar com o servidor/,
  );
  assert.match(getChatFailureMessage(new Error("Other")), /carregar as mensagens/);
});

test("the dates are the ones of the device", () => {
  assert.equal(getLocalDateValue(new Date(2026, 0, 2, 0, 1)), "2026-01-02");
  assert.equal(formatLocalDateTime(new Date(2026, 0, 2, 0, 1)), "02/01/2026 às 00:01");
});
