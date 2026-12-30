import assert from "node:assert/strict";
import { test } from "node:test";

import { createAdminChatApi, type ChatMessageFilters } from "./admin-chat-api.ts";
import { createApiClient } from "./api-client.ts";

const MUTED_UNTIL = "2026-12-29T12:00:00.000Z";
const SENDER = { club: null, id: "player-id", isDeleted: false, level: 3, name: "Canhotinha10" };
const GLOBAL_MESSAGE = {
  body: "Oi",
  club: null,
  createdAt: "2026-12-29T11:00:00.000Z",
  id: "message-id",
  isDeleted: false,
  scope: "global",
  sender: SENDER,
};
const CLUB_MESSAGE = { ...GLOBAL_MESSAGE, club: { id: "club-id", name: "Bahia" }, scope: "club" };
const CHAT_MUTE = {
  chatMutedBy: { id: "admin-id", name: "Moderadora" },
  chatMutedUntil: MUTED_UNTIL,
  chatMuteReason: "Propaganda",
  player: { id: "player-id", name: "Canhotinha10" },
};
const PLAYER_WITHOUT_CLUB = { club: null, id: "player-id", name: "Canhotinha10" };
const GLOBAL_FILTERS: ChatMessageFilters = { clubId: null, scope: "global", search: "" };

/** Answers the requests with `responses`, in order, and then always with the last one. */
function createTestApi(...responses: unknown[]) {
  const requests: string[] = [];
  const adminChatApi = createAdminChatApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      const responseBody = responses[Math.min(requests.length, responses.length - 1)];
      requests.push(`${init?.method} ${input} ${init?.body ?? ""}`.trim());

      return responseBody === undefined ? new Response(null, { status: 204 }) : Response.json(responseBody);
    },
  }));

  return { adminChatApi, requests };
}

function repeat<Item>(item: Item, count: number): Item[] {
  return Array.from({ length: count }, () => item);
}

test("mutes a player with a reason and returns the date that the server kept", async () => {
  const { adminChatApi, requests } = createTestApi({ chatMutedUntil: MUTED_UNTIL, playerId: "player-id" });
  const until = new Date(MUTED_UNTIL);

  assert.deepEqual(await adminChatApi.setChatMute("player-id", { reason: "Propaganda", until }), until);
  await adminChatApi.setChatMute("player-id", { reason: null, until });

  assert.deepEqual(requests, [
    `PATCH http://api.test/admin/players/player-id/chat-mute {"reason":"Propaganda","until":"${MUTED_UNTIL}"}`,
    `PATCH http://api.test/admin/players/player-id/chat-mute {"reason":null,"until":"${MUTED_UNTIL}"}`,
  ]);
});

test("lets a player write again", async () => {
  const { adminChatApi, requests } = createTestApi({ chatMutedUntil: null, playerId: "player-id" });

  assert.equal(await adminChatApi.setChatMute("player-id", null), null);
  assert.deepEqual(requests, ['PATCH http://api.test/admin/players/player-id/chat-mute {"until":null}']);
});

test("an answer without a date that can be read is not a failure", async () => {
  for (const responseBody of [null, {}, { chatMutedUntil: "tomorrow" }, "text"]) {
    const { adminChatApi } = createTestApi(responseBody);

    assert.equal(await adminChatApi.setChatMute("player-id", { reason: null, until: new Date(MUTED_UNTIL) }), null);
  }
});

test("deletes a message of the global chat or of the chat of a club", async () => {
  const { adminChatApi, requests } = createTestApi(undefined);

  await adminChatApi.deleteMessage("global", "message-id");
  await adminChatApi.deleteMessage("club", "../message");

  assert.deepEqual(requests, [
    "DELETE http://api.test/admin/chat/global/message-id",
    "DELETE http://api.test/admin/chat/club/..%2Fmessage",
  ]);
});

test("sends only the filters that the chat accepts", async () => {
  const { adminChatApi, requests } = createTestApi({ messages: [], nextBefore: null });

  await adminChatApi.getLatestMessages(GLOBAL_FILTERS, 20);
  await adminChatApi.getLatestMessages({ clubId: "club-id", scope: "global", search: "100% gol" }, 20);
  await adminChatApi.getLatestMessages({ clubId: "club-id", scope: "club", search: "" }, 20);
  await adminChatApi.getLatestMessages({ clubId: null, scope: "club", search: "" }, 20);

  assert.deepEqual(requests, [
    "GET http://api.test/admin/chat/global?limit=20",
    "GET http://api.test/admin/chat/global?limit=20&search=100%25+gol",
    "GET http://api.test/admin/chat/club?clubId=club-id&limit=20",
    "GET http://api.test/admin/chat/club?limit=20",
  ]);
});

test("reads the messages in the order of the server and leaves out the ones that it cannot read", async () => {
  const deletedMessage = { ...GLOBAL_MESSAGE, id: "deleted-id", isDeleted: true };
  const { adminChatApi } = createTestApi({
    messages: [GLOBAL_MESSAGE, deletedMessage, CLUB_MESSAGE, { ...CLUB_MESSAGE, club: null }, { id: "other-id" }, null],
    nextBefore: "other-id",
  });

  assert.deepEqual(await adminChatApi.getLatestMessages(GLOBAL_FILTERS, 20), {
    hasMore: true,
    items: [GLOBAL_MESSAGE, deletedMessage, CLUB_MESSAGE],
  });
});

test("asks for more than 100 messages in more than one request, and stops at the last page", async () => {
  const { adminChatApi, requests } = createTestApi(
    { messages: repeat(GLOBAL_MESSAGE, 100), nextBefore: "hundredth-id" },
    { messages: repeat(GLOBAL_MESSAGE, 5), nextBefore: null },
  );
  const { hasMore, items } = await adminChatApi.getLatestMessages(GLOBAL_FILTERS, 220);

  assert.deepEqual([hasMore, items.length], [false, 105]);
  assert.deepEqual(requests, [
    "GET http://api.test/admin/chat/global?limit=100",
    "GET http://api.test/admin/chat/global?before=hundredth-id&limit=100",
  ]);
});

test("reads the active mutes, with or without a reason and an author", async () => {
  const oldChatMute = { ...CHAT_MUTE, chatMutedBy: null, chatMuteReason: null };
  const { adminChatApi, requests } = createTestApi({
    limit: 20,
    mutes: [CHAT_MUTE, oldChatMute, { ...CHAT_MUTE, chatMutedUntil: null }],
    page: 1,
    total: 21,
  });

  assert.deepEqual(await adminChatApi.getActiveMutes(20), { hasMore: true, items: [CHAT_MUTE, oldChatMute] });
  assert.deepEqual(requests, ["GET http://api.test/admin/chat/mutes?limit=20&page=1"]);
});

test("finds the players by name, the ones without a club too", async () => {
  const { adminChatApi, requests } = createTestApi({
    limit: 20,
    page: 1,
    players: [PLAYER_WITHOUT_CLUB, { ...PLAYER_WITHOUT_CLUB, club: { id: "club-id", name: "Bahia" } }, { name: "?" }],
    total: 2,
  });
  const { hasMore, items } = await adminChatApi.findPlayers("canhotinha & cia", 20);

  assert.equal(hasMore, false);
  assert.deepEqual(items.map(({ club }) => club?.name ?? null), [null, "Bahia"]);
  assert.deepEqual(requests, ["GET http://api.test/admin/players?limit=20&page=1&search=canhotinha+%26+cia"]);
});

test("asks for more than 100 players with pages of the same size, and returns only the ones that were asked", async () => {
  const { adminChatApi, requests } = createTestApi({ players: repeat(PLAYER_WITHOUT_CLUB, 100), total: 500 });
  const { hasMore, items } = await adminChatApi.findPlayers("a", 120);

  assert.deepEqual([hasMore, items.length], [true, 120]);
  assert.deepEqual(requests, [
    "GET http://api.test/admin/players?limit=100&page=1&search=a",
    "GET http://api.test/admin/players?limit=100&page=2&search=a",
  ]);
});

test("an answer without the list is a failure, not an empty list", async () => {
  for (const responseBody of [null, {}, { messages: "text", mutes: "text", players: "text" }, { mutes: [{}], messages: [{}], players: [{}] }]) {
    const { adminChatApi } = createTestApi(responseBody);

    await assert.rejects(adminChatApi.getLatestMessages(GLOBAL_FILTERS, 20));
    await assert.rejects(adminChatApi.getActiveMutes(20));
    await assert.rejects(adminChatApi.findPlayers("a", 20));
  }
});
