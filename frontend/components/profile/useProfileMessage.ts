"use client";

import { useState } from "react";

import { getSendFailure } from "@/components/messages/messages-view";
import { getPrivateThreadKey } from "@/lib/chat-api";
import { getMessagesClients } from "@/lib/messages";
import { SERVER_URL } from "@/lib/server-url";
import { EMPTY_CHAT_COMPOSER, useChatStore } from "@/stores/chatStore";

type ProfileMessage = {
  changeDraft: (draft: string) => void;
  draft: string;
  /** Why the message was not sent, or `null`. */
  failureMessage: string | null;
  isSending: boolean;
  /** The last message was sent, and the player has not written another one. */
  isSent: boolean;
  send: () => void;
};

/** The draft is the same one of the private chat with the player. */
function useServerProfileMessage(playerId: string): ProfileMessage {
  const threadKey = getPrivateThreadKey(playerId);
  const { draft, isSending, sendError } =
    useChatStore((state) => state.composers[threadKey]) ?? EMPTY_CHAT_COMPOSER;
  const [isSubmitted, setIsSubmitted] = useState(false);

  return {
    changeDraft: (nextDraft) => {
      const chatClient = getMessagesClients()?.chatClient;
      setIsSubmitted(false);
      chatClient?.clearSendError(threadKey);
      chatClient?.setDraft(threadKey, nextDraft);
    },
    draft,
    failureMessage: sendError ? getSendFailure(sendError.error).message : null,
    isSending,
    isSent: isSubmitted && !isSending && !sendError,
    send: () => {
      if (draft.trim()) {
        setIsSubmitted(true);
        getMessagesClients()?.chatClient.sendDraft(threadKey);
      }
    },
  };
}

function useMockProfileMessage(): ProfileMessage {
  const [draft, setDraft] = useState("");

  return { changeDraft: setDraft, draft, failureMessage: null, isSending: false, isSent: false, send: () => {} };
}

export const useProfileMessage: (playerId: string) => ProfileMessage = SERVER_URL
  ? useServerProfileMessage
  : useMockProfileMessage;
