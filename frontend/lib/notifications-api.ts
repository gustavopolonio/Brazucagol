import type { createApiClient } from "./api-client.ts";
import { isDateText, readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "patch">;

const REQUEST_TIMEOUT_MILLISECONDS = 8_000;

/** The most notifications that the server returns. It has no pages. */
export const MAX_NOTIFICATIONS = 100;

/** One notification of `GET /players/notifications` or of the socket. */
export type PlayerNotification = {
  createdAt: string;
  id: string;
  /** Its fields depend on the type and are not checked here. */
  payload: Record<string, unknown>;
  readAt: string | null;
  /** Not a union: a type that this version of the app does not know is shown with a generic text. */
  type: string;
};

/** For the API and for the socket event: neither is checked by the types. */
export function isPlayerNotification(value: unknown): value is PlayerNotification {
  const notification = value as Unverified<PlayerNotification>;

  return (
    typeof notification?.id === "string" &&
    typeof notification.type === "string" &&
    typeof notification.payload === "object" &&
    notification.payload !== null &&
    isDateText(notification.createdAt) &&
    (notification.readAt === null || isDateText(notification.readAt))
  );
}

export function createNotificationsApi(client: ApiClient) {
  function createSignal(signal: AbortSignal): AbortSignal {
    return AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS)]);
  }

  return {
    /** From the newest one to the oldest one. */
    async getNotifications(signal: AbortSignal): Promise<PlayerNotification[]> {
      const response = await client.get<Unverified<{ notifications: PlayerNotification[] }>>("/players/notifications", {
        query: { limit: MAX_NOTIFICATIONS },
        signal: createSignal(signal),
      });

      return readList(response?.notifications, isPlayerNotification);
    },

    async getUnreadCount(signal: AbortSignal): Promise<number> {
      const response = await client.get<Unverified<{ unreadCount: number }>>("/players/notifications/unread-count", {
        signal: createSignal(signal),
      });

      if (typeof response?.unreadCount !== "number") {
        throw new Error("The API answered without the unread count");
      }

      return response.unreadCount;
    },

    async markAllAsRead(signal: AbortSignal): Promise<void> {
      await client.patch("/players/notifications/read-all", { signal: createSignal(signal) });
    },

    async markAsRead(notificationId: string, signal: AbortSignal): Promise<void> {
      await client.patch(`/players/notifications/${encodeURIComponent(notificationId)}/read`, {
        signal: createSignal(signal),
      });
    },
  };
}

export type NotificationsApi = ReturnType<typeof createNotificationsApi>;
