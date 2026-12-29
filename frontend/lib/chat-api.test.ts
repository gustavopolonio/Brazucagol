import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createChatApi } from "./chat-api.ts";

const SENDER = { club: { logoUrl: null, name: "Aurora" }, id: "player-2", isDeleted: false, level: 3, name: "Lipe" };
const GLOBAL_MESSAGE = {
  body: "<b>Oi</b>",
  createdAt: "2026-05-01T12:00:00.000Z",
  id: "message-1",
  scope: "global",
  sender: SENDER,
};
const CLUB_MESSAGE = { ...GLOBAL_MESSAGE, clubId: "club-1", scope: "club" };
const PRIVATE_MESSAGE = { ...GLOBAL_MESSAGE, readAt: null, recipientPlayerId: "player-1", scope: "private" };
const CONVERSATION = {
  lastMessage: { body: "Oi", createdAt: "2026-05-01T12:00:00.000Z", id: "message-1", senderPlayerId: "player-2" },
  player: SENDER,
  unreadCount: 2,
};
const { signal } = new AbortController();

function createTestApi(responseBody: unknown, status = 200) {
  const requests: string[] = [];
  const chatApi = createChatApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push([init?.method, String(input), init?.body].filter(Boolean).join(" "));
      return Response.json(responseBody, { status });
    },
  }));

  return { chatApi, requests };
}

test("reads a page of each chat, from the oldest message to the newest one", async () => {
  const newerMessage = { ...GLOBAL_MESSAGE, id: "message-2" };
  const { chatApi, requests } = createTestApi({ messages: [newerMessage, GLOBAL_MESSAGE], nextBefore: "message-1" });

  assert.deepEqual(await chatApi.getHistory("global", { limit: 50, signal }), {
    messages: [GLOBAL_MESSAGE, newerMessage],
    nextBefore: "message-1",
  });
  await chatApi.getHistory("club", { limit: 50, signal });
  await chatApi.getHistory("private:player-2", { before: "message-1", limit: 20, signal });

  assert.deepEqual(requests, [
    "GET http://api.test/chat/global?limit=50",
    "GET http://api.test/chat/club?limit=50",
    "GET http://api.test/chat/private/player-2?before=message-1&limit=20",
  ]);
});

test("leaves out the messages that it cannot read", async () => {
  const unreadableMessages = [
    null,
    "message",
    {},
    { ...GLOBAL_MESSAGE, id: 1 },
    { ...GLOBAL_MESSAGE, body: null },
    { ...GLOBAL_MESSAGE, createdAt: "yesterday" },
    { ...GLOBAL_MESSAGE, scope: "other" },
    { ...GLOBAL_MESSAGE, sender: null },
    { ...GLOBAL_MESSAGE, sender: { ...SENDER, name: null } },
    { ...GLOBAL_MESSAGE, sender: { ...SENDER, club: { name: 1 } } },
    { ...CLUB_MESSAGE, clubId: undefined },
    { ...PRIVATE_MESSAGE, readAt: "never" },
    { ...PRIVATE_MESSAGE, recipientPlayerId: undefined },
  ];
  const readableMessages = [PRIVATE_MESSAGE, CLUB_MESSAGE, GLOBAL_MESSAGE];
  const { chatApi } = createTestApi({ messages: [...unreadableMessages, ...readableMessages], nextBefore: null });

  assert.deepEqual(
    (await chatApi.getHistory("global", { limit: 50, signal })).messages,
    [...readableMessages].reverse(),
  );
  await assert.rejects(
    createTestApi({ messages: unreadableMessages }).chatApi.getHistory("global", { limit: 50, signal }),
    /cannot be read/,
  );

  for (const responseBody of [null, {}, "text", { messages: {} }]) {
    await assert.rejects(
      createTestApi(responseBody).chatApi.getHistory("global", { limit: 50, signal }),
      /without the list/,
    );
  }
});

test("reads the conversations", async () => {
  const unreadableConversations = [
    null,
    { ...CONVERSATION, player: null },
    { ...CONVERSATION, unreadCount: "2" },
    { ...CONVERSATION, lastMessage: null },
  ];
  const { chatApi, requests } = createTestApi({ conversations: [...unreadableConversations, CONVERSATION] });

  assert.deepEqual(await chatApi.getPrivateConversations(signal), [CONVERSATION]);
  assert.deepEqual(requests, ["GET http://api.test/chat/private/conversations"]);
  assert.deepEqual(await createTestApi({ conversations: [] }).chatApi.getPrivateConversations(signal), []);
  await assert.rejects(
    createTestApi({ conversations: unreadableConversations }).chatApi.getPrivateConversations(signal),
    /cannot be read/,
  );
});

test("reads the logged in player, with or without a club", async () => {
  const club = { id: "club-1", logoUrl: null, name: "Aurora" };

  assert.deepEqual(await createTestApi({ club, coins: 5, id: "player-1" }).chatApi.getOwnPlayer(signal), {
    club,
    id: "player-1",
  });
  assert.deepEqual(await createTestApi({ club: null, id: "player-1" }).chatApi.getOwnPlayer(signal), {
    club: null,
    id: "player-1",
  });
  await assert.rejects(createTestApi({}).chatApi.getOwnPlayer(signal), /without the player/);
});

test("sends a message and marks a conversation as read", async () => {
  const { chatApi, requests } = createTestApi({ message: PRIVATE_MESSAGE }, 201);

  assert.deepEqual(await chatApi.sendMessage("private:player-1", "Oi", signal), PRIVATE_MESSAGE);
  await chatApi.sendMessage("club", "Oi", signal);
  await chatApi.markConversationAsRead("player-1", signal);
  assert.deepEqual(requests, [
    'POST http://api.test/chat/private/player-1 {"body":"Oi"}',
    'POST http://api.test/chat/club {"body":"Oi"}',
    "POST http://api.test/chat/private/player-1/read",
  ]);

  // It was sent, so it is not an error.
  assert.equal(await createTestApi({ message: null }, 201).chatApi.sendMessage("global", "Oi", signal), null);
});

test("keeps the details of a refusal", async () => {
  const { chatApi } = createTestApi({ error: "rate_limited", retryAfterMs: 2_400 }, 429);

  await assert.rejects(chatApi.sendMessage("global", "Oi", signal), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.serverMessage, "rate_limited");
    assert.deepEqual(error.responseBody, { error: "rate_limited", retryAfterMs: 2_400 });
    return true;
  });
});
