import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { INITIAL_NOTIFICATIONS_STATE, useNotificationsStore } from "../stores/notificationsStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import type { PlayerNotification } from "./notifications-api.ts";
import {
  createNotificationsClient,
  RESYNC_DELAY_MILLISECONDS,
  type NotificationsClient,
} from "./notifications-client.ts";

const startedClients: NotificationsClient[] = [];

function createNotification(number: number, readAt: string | null = null): PlayerNotification {
  return {
    createdAt: new Date(Date.UTC(2026, 0, 1) + number * 1000).toISOString(),
    id: `notification-${number}`,
    payload: {},
    readAt,
    type: "system",
  };
}

async function letRequestsFinish() {
  await new Promise((resolve) => setImmediate(resolve));
}

/** The test plays the server: it changes `server` and sends the events. */
function createTestClient() {
  const server = { failure: null as Error | null, notifications: [] as PlayerNotification[] };
  const requests: string[] = [];
  let listener: ((notification: PlayerNotification) => void) | null = null;

  async function answer<Value>(request: string, getValue: () => Value): Promise<Value> {
    requests.push(request);

    if (server.failure) {
      throw server.failure;
    }

    return getValue();
  }

  function setRead(isRead: (notification: PlayerNotification) => boolean) {
    server.notifications = server.notifications.map((notification) =>
      isRead(notification) ? { ...notification, readAt: "2026-01-02T00:00:00.000Z" } : notification,
    );
  }

  const client = createNotificationsClient({
    api: {
      getNotifications: () => answer("list", () => server.notifications),
      getUnreadCount: () =>
        answer("count", () => server.notifications.filter(({ readAt }) => readAt === null).length),
      markAllAsRead: () => answer("read all", () => setRead(() => true)),
      markAsRead: (notificationId) => answer(`read ${notificationId}`, () => setRead(({ id }) => id === notificationId)),
    },
    socketClient: {
      on: (_eventName, addedListener) => {
        listener = addedListener as (notification: PlayerNotification) => void;
        return () => (listener = null);
      },
    },
  });

  startedClients.push(client);

  return {
    client,
    receive: async (notification: unknown) => {
      listener?.(notification as PlayerNotification);
      await letRequestsFinish();
    },
    requests,
    server,
  };
}

function getItems() {
  const { list } = useNotificationsStore.getState();
  assert.equal(list.status, "ready");
  return list.status === "ready" ? list.items : [];
}

function getUnreadCount() {
  return useNotificationsStore.getState().unreadCount;
}

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  useNotificationsStore.setState(INITIAL_NOTIFICATIONS_STATE);
  useSocketConnectionStore.getState().setConnection("disconnected");
});

afterEach(() => {
  // They share the store.
  startedClients.splice(0).forEach((client) => client.stop());
  mock.timers.reset();
});

test("loads only the count until the list opens", async () => {
  const { client, requests, server } = createTestClient();
  server.notifications = [createNotification(2), createNotification(1)];
  client.start();
  await letRequestsFinish();
  assert.deepEqual(requests, ["count"]);
  assert.equal(getUnreadCount(), 2);

  client.openList();
  await letRequestsFinish();
  assert.equal(getItems().length, 2);
});

test("a new notification updates the count and the open list", async () => {
  const { client, receive, server } = createTestClient();
  client.start();
  client.openList();
  await letRequestsFinish();

  const notification = createNotification(1);
  server.notifications = [notification];
  await receive(notification);
  await receive(notification);
  assert.deepEqual(getItems(), [notification]);
  assert.equal(getUnreadCount(), 1);

  await receive({ ...notification, id: 2 });
  await receive(undefined);
  assert.equal(getItems().length, 1);
});

test("marks one and all as read", async () => {
  const { client, requests, server } = createTestClient();
  server.notifications = [createNotification(3), createNotification(2), createNotification(1)];
  client.start();
  client.openList();
  await letRequestsFinish();

  client.markAsRead("notification-2");
  await letRequestsFinish();
  assert.deepEqual(getItems().map(({ readAt }) => readAt === null), [true, false, true]);
  assert.equal(getUnreadCount(), 2);

  client.markAllAsRead();
  client.markAllAsRead();
  assert.equal(useNotificationsStore.getState().isMarkingAll, true);
  await letRequestsFinish();
  assert.deepEqual(getItems().map(({ readAt }) => readAt === null), [false, false, false]);
  assert.equal(getUnreadCount(), 0);
  assert.equal(requests.filter((request) => request === "read all").length, 1);
});

test("a failed mark changes nothing and says so", async () => {
  const { client, server } = createTestClient();
  server.notifications = [createNotification(1)];
  client.start();
  client.openList();
  await letRequestsFinish();

  server.failure = new Error("The server is down");
  client.markAsRead("notification-1");
  await letRequestsFinish();
  assert.equal(getItems()[0].readAt, null);
  assert.equal(getUnreadCount(), 1);
  assert.equal(useNotificationsStore.getState().hasMarkFailed, true);

  server.failure = null;
  client.markAllAsRead();
  await letRequestsFinish();
  assert.equal(useNotificationsStore.getState().hasMarkFailed, false);
  assert.equal(getUnreadCount(), 0);
});

test("a list that does not load can be tried again, and a reconnection updates it", async () => {
  const { client, server } = createTestClient();
  server.failure = new Error("The server is down");
  client.start();
  client.openList();
  await letRequestsFinish();
  assert.equal(useNotificationsStore.getState().list.status, "failed");
  assert.equal(getUnreadCount(), null);

  server.failure = null;
  client.reloadList();
  assert.equal(useNotificationsStore.getState().list.status, "loading");
  await letRequestsFinish();
  assert.deepEqual(getItems(), []);

  server.notifications = [createNotification(1)];
  useSocketConnectionStore.getState().setConnection("connected");
  mock.timers.tick(RESYNC_DELAY_MILLISECONDS);
  await letRequestsFinish();
  assert.equal(getItems().length, 1);
  assert.equal(getUnreadCount(), 1);
});

test("stopping clears everything and ignores the answers on the way", async () => {
  const { client, server } = createTestClient();
  server.notifications = [createNotification(1)];
  client.start();
  client.openList();
  client.stop();
  await letRequestsFinish();
  assert.deepEqual(useNotificationsStore.getState(), INITIAL_NOTIFICATIONS_STATE);
});
