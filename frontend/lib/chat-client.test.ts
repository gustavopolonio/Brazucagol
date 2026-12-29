import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { INITIAL_CHAT_STATE, useChatStore } from "../stores/chatStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { ApiError } from "./api-client.ts";
import type { ChatApi, ChatMessage, ChatPlayer, ChatThreadKey, PrivateConversation } from "./chat-api.ts";
import {
  createChatClient,
  MAX_THREAD_MESSAGES,
  RESYNC_DELAY_MILLISECONDS,
  type ChatClient,
} from "./chat-client.ts";

const OWN_PLAYER: ChatPlayer = { club: { logoUrl: null, name: "Aurora" }, id: "own", isDeleted: false, name: "Eu" };
const OTHER_PLAYER: ChatPlayer = { club: null, id: "other", isDeleted: false, name: "Lipe" };
const PRIVATE_KEY: ChatThreadKey = "private:other";
const startedClients: ChatClient[] = [];

function createMessage(number: number, changes: object = {}): ChatMessage {
  return {
    body: `Mensagem ${number}`,
    createdAt: new Date(Date.UTC(2026, 0, 1) + number * 1000).toISOString(),
    id: `message-${number}`,
    scope: "global",
    sender: OTHER_PLAYER,
    ...changes,
  } as ChatMessage;
}

function createPrivateMessage(number: number, isOwn = false, readAt: string | null = null): ChatMessage {
  return createMessage(number, {
    readAt,
    recipientPlayerId: isOwn ? "other" : "own",
    scope: "private",
    sender: isOwn ? OWN_PLAYER : OTHER_PLAYER,
  });
}

function createMessages(firstNumber: number, lastNumber: number): ChatMessage[] {
  return Array.from({ length: lastNumber - firstNumber + 1 }, (_value, index) => createMessage(firstNumber + index));
}

async function letRequestsFinish() {
  await new Promise((resolve) => setImmediate(resolve));
}

/** The test plays the server: it changes `server` and sends the events. */
function createTestClient() {
  const server = {
    conversations: [] as PrivateConversation[],
    failure: null as Error | null,
    history: {} as Partial<Record<ChatThreadKey, ChatMessage[]>>,
    isPageVisible: true,
    sendFailure: null as Error | null,
  };
  const requests: string[] = [];
  const listeners = new Map<string, (message: ChatMessage) => void>();
  let sentCount = 0;

  async function answer<Value>(request: string, getValue: () => Value): Promise<Value> {
    requests.push(request);

    if (server.failure) {
      throw server.failure;
    }

    return getValue();
  }

  const api: ChatApi = {
    getHistory: (threadKey, { before, limit }) =>
      answer(`history ${threadKey}${before ? ` before ${before}` : ""}`, () => {
        const history = server.history[threadKey] ?? [];
        const end = before ? history.findIndex(({ id }) => id === before) : history.length;
        const messages = history.slice(Math.max(0, end - limit), end);

        return { messages, nextBefore: messages.length === limit ? messages[0].id : null };
      }),
    getOwnPlayer: () => answer("own player", () => ({ club: OWN_PLAYER.club, id: OWN_PLAYER.id })),
    getPrivateConversations: () => answer("conversations", () => server.conversations),
    markConversationAsRead: (playerId) => answer(`read ${playerId}`, () => undefined),
    sendMessage: (threadKey, body) =>
      answer(`send ${threadKey} ${body}`, () => {
        if (server.sendFailure) {
          throw server.sendFailure;
        }

        sentCount += 1;
        const number = 1000 + sentCount;
        const message = threadKey === PRIVATE_KEY
          ? createPrivateMessage(number, true)
          : createMessage(number, { sender: OWN_PLAYER });

        return { ...message, body };
      }),
  };
  const client = createChatClient({
    api,
    isPageVisible: () => server.isPageVisible,
    socketClient: {
      on: (eventName, listener) => {
        listeners.set(eventName, listener as (message: ChatMessage) => void);
        return () => listeners.delete(eventName);
      },
    },
  });

  startedClients.push(client);

  return {
    client,
    listeners,
    receive: async (message: unknown, scope = (message as ChatMessage).scope) => {
      listeners.get(`chat:${scope}:message`)?.(message as ChatMessage);
      await letRequestsFinish();
    },
    requests,
    server,
  };
}

function getMessageIds(threadKey: ChatThreadKey) {
  return useChatStore.getState().threads[threadKey]?.messages.map(({ id }) => id) ?? [];
}

function getConversations() {
  const { conversations } = useChatStore.getState();
  assert.equal(conversations.status, "ready");
  return conversations.status === "ready" ? conversations.items : [];
}

async function reconnect() {
  const { setConnection } = useSocketConnectionStore.getState();
  setConnection("connecting");
  setConnection("connected");
  mock.timers.tick(RESYNC_DELAY_MILLISECONDS);
  await letRequestsFinish();
}

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  useChatStore.setState(INITIAL_CHAT_STATE);
  useSocketConnectionStore.getState().setConnection("disconnected");
});

afterEach(() => {
  // They share the stores.
  startedClients.splice(0).forEach((client) => client.stop());
  mock.timers.reset();
});

test("loads a chat when it opens, also when it opened before the start", async () => {
  const { client, requests, server } = createTestClient();
  server.history = { club: [], global: createMessages(1, 3) };

  client.openThread("global");
  assert.deepEqual(requests, []);
  client.start();
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("global"), ["message-1", "message-2", "message-3"]);
  assert.equal(useChatStore.getState().ownPlayer?.id, "own");

  client.openThread("club");
  assert.deepEqual(useChatStore.getState().threads.club?.state, { status: "loading" });
  await letRequestsFinish();
  assert.deepEqual(useChatStore.getState().threads.club?.state, { status: "ready" });
});

test("adds the new messages once, and ignores the ones that it cannot read", async () => {
  const { client, receive, server } = createTestClient();
  server.history.global = createMessages(1, 2);
  client.start();
  client.openThread("global");
  await letRequestsFinish();

  await receive(createMessage(3));
  await receive(createMessage(3));
  await receive({ ...createMessage(4), sender: null });
  await receive(undefined, "global");
  // Nobody opened this one: it is loaded when it opens.
  await receive(createMessage(5, { clubId: "club-1", scope: "club" }));

  assert.deepEqual(getMessageIds("global"), ["message-1", "message-2", "message-3"]);
  assert.equal(useChatStore.getState().threads.club, undefined);
});

test("keeps a message that arrives while the history loads", async () => {
  const { client, listeners, server } = createTestClient();
  server.history.global = createMessages(1, 60);
  client.start();
  client.openThread("global");
  listeners.get("chat:global:message")?.(createMessage(61));
  await letRequestsFinish();

  assert.equal(getMessageIds("global").length, 51);
  assert.equal(getMessageIds("global").at(-1), "message-61");
  assert.equal(useChatStore.getState().threads.global?.nextBefore, "message-11");
});

test("loads the older messages page by page, up to the limit", async () => {
  const { client, receive, server } = createTestClient();
  server.history.global = createMessages(1, 700);
  client.start();
  client.openThread("global");
  await letRequestsFinish();
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [50, "message-651"]);

  client.loadOlderMessages("global");
  // A double click asks once.
  client.loadOlderMessages("global");
  await letRequestsFinish();
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [100, "message-601"]);

  for (let pageNumber = 0; pageNumber < 20; pageNumber += 1) {
    client.loadOlderMessages("global");
    await letRequestsFinish();
  }

  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [MAX_THREAD_MESSAGES, "message-201"]);

  await receive(createMessage(701));
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [MAX_THREAD_MESSAGES, "message-202"]);
  assert.equal(useChatStore.getState().threads.global?.nextBefore, "message-202");
});

test("a page of older messages that fails can be asked again", async () => {
  const { client, server } = createTestClient();
  server.history.global = createMessages(1, 60);
  client.start();
  client.openThread("global");
  await letRequestsFinish();

  server.failure = new Error("The server is down");
  client.loadOlderMessages("global");
  await letRequestsFinish();
  assert.equal(useChatStore.getState().threads.global?.olderMessagesStatus, "failed");
  assert.equal(getMessageIds("global").length, 50);

  server.failure = null;
  client.loadOlderMessages("global");
  await letRequestsFinish();
  assert.equal(getMessageIds("global").length, 60);
  assert.equal(useChatStore.getState().threads.global?.nextBefore, null);
});

test("a reconnection loads what was missed, without gaps", async () => {
  const { client, server } = createTestClient();
  server.history = { club: [createMessage(1, { clubId: "club-1", scope: "club" })], global: createMessages(1, 60) };
  client.start();
  const closeClub = client.openThread("club");
  client.openThread("global");
  await letRequestsFinish();
  client.loadOlderMessages("global");
  await letRequestsFinish();
  closeClub();

  // Few new messages: the older ones stay.
  server.history.global = createMessages(1, 70);
  await reconnect();
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global").at(-1)], [70, "message-70"]);
  // The closed one is loaded when it opens again.
  assert.equal(useChatStore.getState().threads.club, undefined);

  // More than a page: some are between the known ones and the new page.
  server.history.global = createMessages(1, 200);
  await reconnect();
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [50, "message-151"]);
  assert.equal(useChatStore.getState().threads.global?.nextBefore, "message-151");
});

test("a deleted message goes away when the chat is opened or loaded again", async () => {
  const { client, server } = createTestClient();
  server.history.global = createMessages(1, 3);
  client.start();
  const closeGlobal = client.openThread("global");
  await letRequestsFinish();
  closeGlobal();

  server.history.global = [createMessage(1), createMessage(3)];
  client.openThread("global");
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("global"), ["message-1", "message-3"]);

  // The newest one.
  server.history.global = [createMessage(1)];
  client.reloadThread("global");
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("global"), ["message-1"]);

  server.history.global = [];
  client.reloadThread("global");
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("global"), []);
});

test("a reconnection removes the deleted messages of an open chat, and keeps the ones before the page", async () => {
  const { client, server } = createTestClient();
  server.history.global = createMessages(1, 120);
  client.start();
  client.openThread("global");
  await letRequestsFinish();
  client.loadOlderMessages("global");
  await letRequestsFinish();
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [100, "message-21"]);

  // One in the middle of the page and the newest one, while there was no connection. Another one is new.
  server.history.global = createMessages(1, 121).filter(({ id }) => !["message-100", "message-120"].includes(id));
  await reconnect();

  const expectedIds = createMessages(21, 121)
    .map(({ id }) => id)
    .filter((id) => !["message-100", "message-120"].includes(id));
  assert.deepEqual(getMessageIds("global"), expectedIds);
  assert.equal(useChatStore.getState().threads.global?.nextBefore, "message-21");

  client.loadOlderMessages("global");
  await letRequestsFinish();
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [119, "message-1"]);
});

test("a message older than the page stays, also in the same millisecond as the start of the page", async () => {
  const { client, server } = createTestClient();
  const { createdAt } = createMessage(11);
  server.history.global = createMessages(1, 60).map((message) =>
    message.id === "message-10" ? { ...message, createdAt } : message,
  );
  client.start();
  client.openThread("global");
  await letRequestsFinish();
  client.loadOlderMessages("global");
  await letRequestsFinish();

  client.reloadThread("global");
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("global"), createMessages(1, 60).map(({ id }) => id));
});

test("a message that arrives while the chat is loaded again stays, and a deleted one does not", async () => {
  const { client, listeners, server } = createTestClient();
  server.history.global = createMessages(1, 3);
  client.start();
  client.openThread("global");
  await letRequestsFinish();

  // The server read the page before the message 4 was sent.
  server.history.global = [createMessage(1), createMessage(3)];
  client.reloadThread("global");
  listeners.get("chat:global:message")?.(createMessage(4));
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("global"), ["message-1", "message-3", "message-4"]);

  // It was already there when this page was asked: now it is known that it was deleted.
  client.reloadThread("global");
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("global"), ["message-1", "message-3"]);
});

test("a page of older messages that arrives while the chat is loaded again stays", async () => {
  const { client, server } = createTestClient();
  server.history.global = createMessages(1, 60);
  client.start();
  client.openThread("global");
  await letRequestsFinish();

  client.loadOlderMessages("global");
  client.reloadThread("global");
  await letRequestsFinish();
  assert.equal(getMessageIds("global").length, 60);
  assert.equal(useChatStore.getState().threads.global?.nextBefore, null);
});

test("a message received before the resync does not hide a gap", async () => {
  const { client, receive, server } = createTestClient();
  server.history.global = createMessages(1, 60);
  client.start();
  client.openThread("global");
  await letRequestsFinish();

  // The messages from 61 to 199 were sent without a connection.
  server.history.global = createMessages(1, 200);
  await receive(createMessage(200));
  await reconnect();
  assert.deepEqual([getMessageIds("global").length, getMessageIds("global")[0]], [50, "message-151"]);
  assert.equal(useChatStore.getState().threads.global?.nextBefore, "message-151");
});

test("a refresh that fails keeps the messages, but not the ones of a club that the player left", async () => {
  const { client, server } = createTestClient();
  server.history.club = [createMessage(1, { clubId: "club-1", scope: "club" })];
  client.start();
  client.openThread("club");
  await letRequestsFinish();

  server.failure = new Error("The server is down");
  client.reloadThread("club");
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("club"), ["message-1"]);
  assert.equal(useChatStore.getState().threads.club?.state.status, "ready");

  server.failure = new ApiError({ serverMessage: "not_in_club", status: 403 });
  client.reloadThread("club");
  await letRequestsFinish();
  assert.deepEqual(getMessageIds("club"), []);
  assert.deepEqual(useChatStore.getState().threads.club?.state, { error: server.failure, status: "failed" });
});

test("a message of another club replaces the ones of the previous club", async () => {
  const { client, receive, server } = createTestClient();
  server.history.club = [createMessage(1, { clubId: "club-1", scope: "club" })];
  client.start();
  client.openThread("club");
  await letRequestsFinish();

  const newMessage = createMessage(2, { clubId: "club-2", scope: "club" });
  server.history.club = [newMessage];
  await receive(newMessage);
  assert.deepEqual(getMessageIds("club"), ["message-2"]);
});

test("a chat that does not load shows why, and can be tried again", async () => {
  const { client, server } = createTestClient();
  server.failure = new Error("The server is down");
  client.start();
  client.openThread("global");
  await letRequestsFinish();
  assert.equal(useChatStore.getState().threads.global?.state.status, "failed");
  assert.equal(useChatStore.getState().conversations.status, "failed");

  server.failure = null;
  server.history.global = createMessages(1, 2);
  client.reloadThread("global");
  client.reloadConversations();
  await letRequestsFinish();
  assert.equal(getMessageIds("global").length, 2);
  assert.deepEqual(getConversations(), []);
});

test("a private message to a closed chat is unread, and opening the chat marks it as read", async () => {
  const { client, receive, requests, server } = createTestClient();
  client.start();
  await letRequestsFinish();

  await receive(createPrivateMessage(1));
  await receive(createPrivateMessage(2));
  await receive(createPrivateMessage(2));
  assert.deepEqual(
    getConversations().map(({ lastMessage, player, unreadCount }) => [player.id, lastMessage.id, unreadCount]),
    [["other", "message-2", 2]],
  );

  server.history[PRIVATE_KEY] = [createPrivateMessage(1), createPrivateMessage(2)];
  client.openThread(PRIVATE_KEY);
  await letRequestsFinish();
  assert.equal(getConversations()[0].unreadCount, 0);
  assert.equal(requests.filter((request) => request === "read other").length, 1);

  // It is on the screen: it is never unread.
  await receive(createPrivateMessage(3));
  assert.equal(getConversations()[0].unreadCount, 0);
  assert.equal(requests.filter((request) => request === "read other").length, 2);
});

test("a message is not read while the page is hidden", async () => {
  const { client, receive, requests, server } = createTestClient();
  client.start();
  client.openThread(PRIVATE_KEY);
  await letRequestsFinish();

  server.isPageVisible = false;
  await receive(createPrivateMessage(1));
  assert.equal(getConversations()[0].unreadCount, 1);
  assert.ok(!requests.includes("read other"));

  server.isPageVisible = true;
  await receive(createPrivateMessage(2));
  assert.equal(getConversations()[0].unreadCount, 0);
});

test("a failed mark keeps the count, and the next message tries again", async () => {
  const { client, receive, server } = createTestClient();
  server.conversations = [{
    lastMessage: { body: "Oi", createdAt: "2026-01-01T00:00:00.000Z", id: "message-0", senderPlayerId: "other" },
    player: OTHER_PLAYER,
    unreadCount: 1,
  }];
  client.start();
  await letRequestsFinish();
  client.openThread(PRIVATE_KEY);
  server.failure = null;
  await Promise.resolve();
  server.failure = new Error("The server is down");
  await letRequestsFinish();
  assert.equal(getConversations()[0].unreadCount, 1);

  server.failure = null;
  await receive(createPrivateMessage(2));
  assert.equal(getConversations()[0].unreadCount, 0);
});

test("a sent message appears once, and the answer of the other player updates the read marks", async () => {
  const { client, receive, server } = createTestClient();
  client.start();
  client.openThread(PRIVATE_KEY);
  await letRequestsFinish();

  client.setDraft(PRIVATE_KEY, "  Oi  ");
  client.sendDraft(PRIVATE_KEY);
  assert.deepEqual(useChatStore.getState().composers[PRIVATE_KEY], { draft: "", isSending: true, sendError: null });
  server.conversations = [{
    lastMessage: { body: "Oi", createdAt: createMessage(1001).createdAt, id: "message-1001", senderPlayerId: "own" },
    player: OTHER_PLAYER,
    unreadCount: 0,
  }];
  await letRequestsFinish();
  await receive({ ...createPrivateMessage(1001, true), body: "Oi" });
  assert.deepEqual(getMessageIds(PRIVATE_KEY), ["message-1001"]);
  // The new conversation comes from the server, because the message does not tell who receives it.
  assert.deepEqual(getConversations().map(({ player }) => player.name), ["Lipe"]);

  server.history[PRIVATE_KEY] = [
    createPrivateMessage(1001, true, "2026-01-02T00:00:00.000Z"),
    createPrivateMessage(1002),
  ];
  await receive(createPrivateMessage(1002));
  const [ownMessage] = useChatStore.getState().threads[PRIVATE_KEY]?.messages ?? [];
  assert.equal(ownMessage.scope === "private" && ownMessage.readAt, "2026-01-02T00:00:00.000Z");
});

test("a refused message goes back to the draft", async () => {
  const { client, requests, server } = createTestClient();
  client.start();
  client.openThread("global");
  await letRequestsFinish();

  server.sendFailure = new ApiError({ serverMessage: "rate_limited", status: 429 });
  client.setDraft("global", "Primeira");
  client.sendDraft("global");
  // Typed while the first one was on the way.
  client.setDraft("global", "Segunda");
  client.sendDraft("global");
  await letRequestsFinish();
  assert.deepEqual(useChatStore.getState().composers.global, {
    draft: "Primeira\nSegunda",
    isSending: false,
    sendError: { error: server.sendFailure },
  });
  assert.equal(requests.filter((request) => request.startsWith("send")).length, 1);

  client.clearSendError("global");
  assert.equal(useChatStore.getState().composers.global?.sendError, null);

  client.setDraft("global", " \n ");
  client.sendDraft("global");
  assert.equal(requests.filter((request) => request.startsWith("send")).length, 1);
});

test("stopping clears everything and ignores the answers on the way", async () => {
  const { client, listeners, server } = createTestClient();
  server.history.global = createMessages(1, 3);
  client.start();
  client.openThread("global");
  client.stop();
  await letRequestsFinish();

  assert.deepEqual(useChatStore.getState(), INITIAL_CHAT_STATE);
  assert.equal(listeners.size, 0);
});
