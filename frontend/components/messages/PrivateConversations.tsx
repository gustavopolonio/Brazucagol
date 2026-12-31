"use client";

import { useMemo } from "react";

import { ChatConversation } from "@/components/messages/ChatConversation";
import { MessageThreadList } from "@/components/messages/MessageThreadList";
import { getPrivateChatThread, toConversationThreads } from "@/components/messages/messages-view";
import { PlayerLink } from "@/components/profile/PlayerLink";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { getPrivateThreadKey, type ChatPlayer } from "@/lib/chat-api";
import { cn } from "@/lib/cn";
import { getMessagesClients } from "@/lib/messages";
import { useChatStore } from "@/stores/chatStore";

/** The list of conversations and the open one. On small screens only one of them fits. */
export function PrivateConversations({
  layout,
  onLinkOpen,
  onPlayerSelect,
  player,
  showChatBackground,
}: Readonly<{
  layout: "floating" | "page";
  /** Called when the link to the profile opens. */
  onLinkOpen?: () => void;
  onPlayerSelect: (player: ChatPlayer | null) => void;
  /** `null` when no conversation is open. It may have no messages yet, so it is not always in the list. */
  player: ChatPlayer | null;
  showChatBackground: boolean;
}>) {
  const conversations = useChatStore((state) => state.conversations);
  const threads = useMemo(
    () => (conversations.status === "ready" ? toConversationThreads(conversations.items, new Date()) : []),
    [conversations],
  );
  const isFloating = layout === "floating";

  function handleThreadSelect(playerId: string) {
    if (conversations.status === "ready") {
      onPlayerSelect(conversations.items.find((conversation) => conversation.player.id === playerId)?.player ?? null);
    }
  }

  if (!player && threads.length === 0) {
    return (
      <ServerListContent
        emptyMessage="Você ainda não tem conversas. Para começar uma, clique no nome de um jogador no chat do clube ou no geral."
        list={conversations}
        onReload={() => getMessagesClients()?.chatClient.reloadConversations()}
      >
        {() => null}
      </ServerListContent>
    );
  }

  const isListShown = threads.length > 0;

  return (
    <div
      className={cn(
        "grid gap-4",
        isFloating ? "h-full grid-rows-[minmax(0,1fr)] gap-2" : "",
        isListShown ? (isFloating ? "sm:grid-cols-[132px_1fr]" : "lg:grid-cols-[240px_1fr]") : "",
      )}
    >
      {isListShown ? (
        <div className={cn("min-w-0", player ? (isFloating ? "hidden sm:block" : "hidden lg:block") : "")}>
          <MessageThreadList
            activeThreadId={player?.id ?? null}
            layout={layout}
            onThreadSelect={handleThreadSelect}
            showsUnreadOnAvatar={isFloating}
            threads={threads}
          />
        </div>
      ) : null}

      {player ? (
        <div className={cn("min-w-0", isFloating ? "h-full" : "")}>
          <ChatConversation
            headerAction={
              player.isDeleted ? null : (
                <PlayerLink
                  className="shrink-0 rounded-full bg-[var(--homepage-panel-surface-subtle)] px-3 py-2 text-xs font-black text-[var(--homepage-panel-text-strong)]"
                  onClick={onLinkOpen}
                  playerId={player.id}
                >
                  Ver perfil
                </PlayerLink>
              )
            }
            isReadOnly={player.isDeleted}
            key={player.id}
            layout={layout}
            onBack={isListShown ? () => onPlayerSelect(null) : undefined}
            showChatBackground={showChatBackground}
            thread={getPrivateChatThread(player)}
            threadKey={getPrivateThreadKey(player.id)}
          />
        </div>
      ) : (
        <p
          className={cn(
            "items-center justify-center p-4 text-center text-sm font-bold text-[var(--homepage-panel-text-muted)]",
            isFloating ? "hidden sm:flex" : "hidden lg:flex",
          )}
        >
          Escolha uma conversa.
        </p>
      )}
    </div>
  );
}
