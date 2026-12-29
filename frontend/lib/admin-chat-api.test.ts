import assert from "node:assert/strict";
import { test } from "node:test";

import { createAdminChatApi } from "./admin-chat-api.ts";
import { createApiClient } from "./api-client.ts";

const MUTED_UNTIL = "2026-12-29T12:00:00.000Z";

function createTestApi(createResponse: () => Response) {
  const requests: string[] = [];
  const adminChatApi = createAdminChatApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push(`${init?.method} ${input} ${init?.body ?? ""}`.trim());
      return createResponse();
    },
  }));

  return { adminChatApi, requests };
}

test("mutes a player until a date and returns the one that the server kept", async () => {
  const { adminChatApi, requests } = createTestApi(() =>
    Response.json({ chatMutedUntil: MUTED_UNTIL, playerId: "player-id" }),
  );

  assert.deepEqual(await adminChatApi.setChatMute("player-id", new Date(MUTED_UNTIL)), new Date(MUTED_UNTIL));
  assert.deepEqual(requests, [
    `PATCH http://api.test/admin/players/player-id/chat-mute {"until":"${MUTED_UNTIL}"}`,
  ]);
});

test("lets a player write again", async () => {
  const { adminChatApi, requests } = createTestApi(() => Response.json({ chatMutedUntil: null, playerId: "player-id" }));

  assert.equal(await adminChatApi.setChatMute("player-id", null), null);
  assert.deepEqual(requests, ['PATCH http://api.test/admin/players/player-id/chat-mute {"until":null}']);
});

test("an answer without a date that can be read is not a failure", async () => {
  for (const responseBody of [null, {}, { chatMutedUntil: "tomorrow" }, "text"]) {
    const { adminChatApi } = createTestApi(() => Response.json(responseBody));

    assert.equal(await adminChatApi.setChatMute("player-id", new Date(MUTED_UNTIL)), null);
  }
});

test("deletes a message of the global chat or of the chat of a club", async () => {
  const { adminChatApi, requests } = createTestApi(() => new Response(null, { status: 204 }));

  await adminChatApi.deleteMessage("global", "message-id");
  await adminChatApi.deleteMessage("club", "../message");

  assert.deepEqual(requests, [
    "DELETE http://api.test/admin/chat/global/message-id",
    "DELETE http://api.test/admin/chat/club/..%2Fmessage",
  ]);
});
