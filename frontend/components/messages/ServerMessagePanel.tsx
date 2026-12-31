"use client";

import { useMemo } from "react";

import { ChatConversation } from "@/components/messages/ChatConversation";
import { NotificationsConversation } from "@/components/messages/NotificationsConversation";
import { PrivateConversations } from "@/components/messages/PrivateConversations";
import type { MessageCategory } from "@/components/messages/messages-data";
import { getClubChatThread, GLOBAL_CHAT_THREAD } from "@/components/messages/messages-view";
import type { ChatPlayer } from "@/lib/chat-api";
import { useChatStore } from "@/stores/chatStore";

/** The messages of the server. `MessagePanel` is the one of the mock data. */
export function ServerMessagePanel({
  category,
  layout = "page",
  onLinkOpen,
  onPlayerSelect,
  privateChatPlayer,
  showChatBackground,
}: Readonly<{
  category: MessageCategory;
  layout?: "floating" | "page";
  /** Called when the link of a notification or of a profile opens in this tab. Must not change between renders. */
  onLinkOpen?: () => void;
  /** Opens the private chat with the player, or none. Must not change between renders. */
  onPlayerSelect: (player: ChatPlayer | null) => void;
  privateChatPlayer: ChatPlayer | null;
  showChatBackground: boolean;
}>) {
  const ownPlayer = useChatStore((state) => state.ownPlayer);
  const clubChatThread = useMemo(() => getClubChatThread(ownPlayer), [ownPlayer]);

  switch (category) {
  case "system":
    return (
      <NotificationsConversation
        layout={layout}
        onLinkOpen={onLinkOpen}
        showChatBackground={showChatBackground}
      />
    );

  case "private":
    return (
      <PrivateConversations
        layout={layout}
        onLinkOpen={onLinkOpen}
        onPlayerSelect={onPlayerSelect}
        player={privateChatPlayer}
        showChatBackground={showChatBackground}
      />
    );

  case "club":
  case "global":
    return (
      <ChatConversation
        key={category}
        layout={layout}
        onAuthorSelect={onPlayerSelect}
        showChatBackground={showChatBackground}
        thread={category === "club" ? clubChatThread : GLOBAL_CHAT_THREAD}
        threadKey={category}
      />
    );
  }
}
