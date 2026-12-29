"use client";

import { messageThreads } from "@/components/messages/messages-data";
import { SERVER_URL } from "@/lib/server-url";
import { useChatStore } from "@/stores/chatStore";
import { useNotificationsStore } from "@/stores/notificationsStore";

/** Zero while it is unknown. */
export function useUnreadNotificationsCount(): number {
  return useNotificationsStore(({ unreadCount }) => unreadCount ?? 0);
}

/** The server has no unread count for the chats of the club and of all the players. */
export function useUnreadPrivateMessagesCount(): number {
  return useChatStore(({ conversations }) =>
    conversations.status === "ready"
      ? conversations.items.reduce((currentCount, { unreadCount }) => currentCount + unreadCount, 0)
      : 0,
  );
}

const MOCK_UNREAD_COUNT = messageThreads.reduce(
  (currentCount, { unreadCount = 0 }) => currentCount + unreadCount,
  0,
);

function useServerUnreadCount(): number {
  return useUnreadNotificationsCount() + useUnreadPrivateMessagesCount();
}

/** Everything that is unread in the messages: private messages and notifications. */
export const useUnreadCount = SERVER_URL ? useServerUnreadCount : () => MOCK_UNREAD_COUNT;
