"use client";

import { useEffect, useMemo } from "react";

import { ConversationNotice } from "@/components/messages/ConversationNotice";
import { ConversationPlaceholder } from "@/components/messages/ConversationPlaceholder";
import { MessageConversation } from "@/components/messages/MessageConversation";
import type { MessageItemView } from "@/components/messages/messages-view";
import { NOTIFICATIONS_THREAD, toNotificationItems } from "@/components/messages/notifications-view";
import { useUnreadNotificationsCount } from "@/components/messages/useUnreadCounts";
import { Button } from "@/components/ui/Button";
import { getMessagesClients } from "@/lib/messages";
import { useNotificationsStore } from "@/stores/notificationsStore";

function renderMarkAsReadButton({ id, isUnread }: MessageItemView) {
  return isUnread ? (
    <Button
      className="w-fit rounded-full bg-[var(--homepage-panel-surface-subtle)] px-3 py-1.5 text-xs font-black text-[var(--homepage-panel-text-strong)] hover:underline"
      onClick={() => getMessagesClients()?.notificationsClient.markAsRead(id)}
    >
      Marcar como lido
    </Button>
  ) : null;
}

export function NotificationsConversation({
  layout,
  showChatBackground,
}: Readonly<{
  layout: "floating" | "page";
  showChatBackground: boolean;
}>) {
  const hasMarkFailed = useNotificationsStore((state) => state.hasMarkFailed);
  const isMarkingAll = useNotificationsStore((state) => state.isMarkingAll);
  const list = useNotificationsStore((state) => state.list);
  const unreadCount = useUnreadNotificationsCount();
  const messages = useMemo(() => (list.status === "ready" ? toNotificationItems(list.items) : []), [list]);

  useEffect(() => getMessagesClients()?.notificationsClient.openList(), []);

  return (
    <MessageConversation
      draft=""
      emptyContent={
        list.status === "failed" ? (
          <ConversationPlaceholder
            onRetry={() => getMessagesClients()?.notificationsClient.reloadList()}
            role="alert"
          >
            {list.failure.message}
          </ConversationPlaceholder>
        ) : (
          <ConversationPlaceholder role="status">
            {list.status === "loading" ? "Carregando..." : "Você ainda não tem avisos."}
          </ConversationPlaceholder>
        )
      }
      headerAction={
        unreadCount > 0 ? (
          <Button
            className="shrink-0 rounded-full px-3 py-2 text-xs font-black"
            disabled={isMarkingAll}
            onClick={() => getMessagesClients()?.notificationsClient.markAllAsRead()}
            variant="secondary"
          >
            Marcar tudo como lido
          </Button>
        ) : null
      }
      layout={layout}
      messages={messages}
      notice={
        hasMarkFailed ? (
          <ConversationNotice isError>Não foi possível marcar como lido. Tente novamente.</ConversationNotice>
        ) : null
      }
      onDraftChange={() => {}}
      onSubmit={(event) => event.preventDefault()}
      renderMessageAction={renderMarkAsReadButton}
      showChatBackground={showChatBackground}
      thread={NOTIFICATIONS_THREAD}
    />
  );
}
