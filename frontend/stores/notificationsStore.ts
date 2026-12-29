import { create } from "zustand";

import type { PlayerNotification } from "../lib/notifications-api.ts";
import type { ServerList } from "../lib/server-list.ts";

export type NotificationsState = {
  hasMarkFailed: boolean;
  isMarkingAll: boolean;
  /** Loaded when the list is opened. From the newest one to the oldest one. */
  list: ServerList<PlayerNotification>;
  /** `null` while it is unknown. */
  unreadCount: number | null;
};

export const INITIAL_NOTIFICATIONS_STATE: NotificationsState = {
  hasMarkFailed: false,
  isMarkingAll: false,
  list: { status: "loading" },
  unreadCount: null,
};

/** Only `lib/notifications-client.ts` writes here. */
export const useNotificationsStore = create<NotificationsState>(() => INITIAL_NOTIFICATIONS_STATE);
