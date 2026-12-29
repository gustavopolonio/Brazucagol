import assert from "node:assert/strict";
import { test } from "node:test";

import { createApiClient } from "./api-client.ts";
import { createNotificationsApi } from "./notifications-api.ts";

const NOTIFICATION = {
  createdAt: "2026-05-01T12:00:00.000Z",
  id: "notification-1",
  payload: { quantity: 1 },
  readAt: null,
  type: "vip_received",
};
const { signal } = new AbortController();

function createTestApi(responseBody: unknown, status = 200) {
  const requests: string[] = [];
  const notificationsApi = createNotificationsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push(`${init?.method} ${String(input)}`);
      return Response.json(responseBody, { status });
    },
  }));

  return { notificationsApi, requests };
}

test("reads the notifications, and leaves out the ones that it cannot read", async () => {
  const unreadableNotifications = [
    null,
    {},
    { ...NOTIFICATION, id: 1 },
    { ...NOTIFICATION, type: null },
    { ...NOTIFICATION, payload: null },
    { ...NOTIFICATION, payload: "text" },
    { ...NOTIFICATION, createdAt: "yesterday" },
    { ...NOTIFICATION, readAt: undefined },
  ];
  const readableNotifications = [{ ...NOTIFICATION, readAt: NOTIFICATION.createdAt }, { ...NOTIFICATION, type: "new" }];
  const { notificationsApi, requests } = createTestApi({
    notifications: [...unreadableNotifications, ...readableNotifications],
  });

  assert.deepEqual(await notificationsApi.getNotifications(signal), readableNotifications);
  assert.deepEqual(requests, ["GET http://api.test/players/notifications?limit=100"]);
  assert.deepEqual(await createTestApi({ notifications: [] }).notificationsApi.getNotifications(signal), []);
  await assert.rejects(
    createTestApi({ notifications: unreadableNotifications }).notificationsApi.getNotifications(signal),
    /cannot be read/,
  );
  await assert.rejects(createTestApi({}).notificationsApi.getNotifications(signal), /without the list/);
});

test("reads the unread count", async () => {
  assert.equal(await createTestApi({ unreadCount: 0 }).notificationsApi.getUnreadCount(signal), 0);
  await assert.rejects(createTestApi({ unreadCount: "3" }).notificationsApi.getUnreadCount(signal), /unread count/);
  await assert.rejects(createTestApi(null).notificationsApi.getUnreadCount(signal), /unread count/);
});

test("marks one or all as read", async () => {
  const { notificationsApi, requests } = createTestApi({});

  await notificationsApi.markAsRead("notification-1", signal);
  await notificationsApi.markAllAsRead(signal);
  assert.deepEqual(requests, [
    "PATCH http://api.test/players/notifications/notification-1/read",
    "PATCH http://api.test/players/notifications/read-all",
  ]);
});
