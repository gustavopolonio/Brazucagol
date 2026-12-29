"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo } from "react";

import { ConversationNotice } from "@/components/messages/ConversationNotice";
import { ConversationPlaceholder } from "@/components/messages/ConversationPlaceholder";
import { MessageConversation } from "@/components/messages/MessageConversation";
import type { MessageItemView } from "@/components/messages/messages-view";
import { NOTIFICATIONS_THREAD, toNotificationItems } from "@/components/messages/notifications-view";
import { useUnreadNotificationsCount } from "@/components/messages/useUnreadCounts";
import { Button } from "@/components/ui/Button";
import { getMessagesClients } from "@/lib/messages";
import { useNotificationsStore } from "@/stores/notificationsStore";

function markAsRead(notificationId: string) {
  getMessagesClients()?.notificationsClient.markAsRead(notificationId);
}

function renderNotificationActions({ id, isUnread, link }: MessageItemView, onLinkOpen?: () => void) {
  return (
    <>
      {link ? (
        // Its `after` covers the whole bubble, so a click anywhere in it opens the link. The button stays above.
        <Link
          className="static! w-fit text-sm font-black text-[var(--homepage-highlight-label)] underline after:absolute after:inset-0 after:z-10"
          href={link.href}
          onClick={isUnread ? () => markAsRead(id) : undefined}
          // Not called when the link opens in another tab.
          onNavigate={onLinkOpen}
        >
          {link.label}
        </Link>
      ) : null}
      {isUnread ? (
        <Button
          className="w-fit rounded-full bg-[var(--homepage-panel-surface-subtle)] px-3 py-1.5 text-xs font-black text-[var(--homepage-panel-text-strong)] hover:underline"
          onClick={() => markAsRead(id)}
        >
          Marcar como lido
        </Button>
      ) : null}
    </>
  );
}

export function NotificationsConversation({
  layout,
  onLinkOpen,
  showChatBackground,
}: Readonly<{
  layout: "floating" | "page";
  /** Called when the link of a notification opens in this tab. Must not change between renders. */
  onLinkOpen?: () => void;
  showChatBackground: boolean;
}>) {
  const hasMarkFailed = useNotificationsStore((state) => state.hasMarkFailed);
  const isMarkingAll = useNotificationsStore((state) => state.isMarkingAll);
  const list = useNotificationsStore((state) => state.list);
  const unreadCount = useUnreadNotificationsCount();
  const messages = useMemo(() => (list.status === "ready" ? toNotificationItems(list.items) : []), [list]);

  const renderMessageAction = useCallback(
    (message: MessageItemView) => renderNotificationActions(message, onLinkOpen),
    [onLinkOpen],
  );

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
      renderMessageAction={renderMessageAction}
      showChatBackground={showChatBackground}
      thread={NOTIFICATIONS_THREAD}
    />
  );
}
