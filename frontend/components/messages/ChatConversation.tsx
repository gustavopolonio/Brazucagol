"use client";

import { useEffect, useMemo, type FormEvent, type ReactNode } from "react";

import { ConversationNotice } from "@/components/messages/ConversationNotice";
import { ConversationPlaceholder } from "@/components/messages/ConversationPlaceholder";
import { MessageConversation } from "@/components/messages/MessageConversation";
import {
  getChatFailureMessage,
  getSendFailure,
  toMessageItems,
  type MessageThreadView,
} from "@/components/messages/messages-view";
import { Button } from "@/components/ui/Button";
import { MAX_CHAT_MESSAGE_LENGTH, type ChatMessage, type ChatPlayer, type ChatThreadKey } from "@/lib/chat-api";
import { MAX_THREAD_MESSAGES } from "@/lib/chat-client";
import { getMessagesClients } from "@/lib/messages";
import { EMPTY_CHAT_COMPOSER, useChatStore, type ChatThread } from "@/stores/chatStore";
import { useSocketConnectionStore } from "@/stores/socketConnectionStore";

const NO_MESSAGES: ChatMessage[] = [];

/** One chat of the server. Render it with `threadKey` as `key`. */
export function ChatConversation({
  headerAction,
  isReadOnly,
  layout,
  onAuthorSelect,
  onBack,
  showChatBackground,
  thread,
  threadKey,
}: Readonly<{
  headerAction?: ReactNode;
  isReadOnly?: boolean;
  layout: "floating" | "page";
  onAuthorSelect?: (author: ChatPlayer) => void;
  onBack?: () => void;
  showChatBackground: boolean;
  thread: MessageThreadView;
  threadKey: ChatThreadKey;
}>) {
  const chatThread = useChatStore((state) => state.threads[threadKey]);
  const composer = useChatStore((state) => state.composers[threadKey]) ?? EMPTY_CHAT_COMPOSER;
  const ownPlayerId = useChatStore((state) => state.ownPlayer?.id ?? null);
  const isConnected = useSocketConnectionStore(({ status }) => status === "connected");
  const chatMessages = chatThread?.state.status === "ready" ? chatThread.messages : NO_MESSAGES;
  const messages = useMemo(() => toMessageItems(chatMessages, ownPlayerId), [chatMessages, ownPlayerId]);
  const { sendError } = composer;
  const sendFailure = useMemo(() => (sendError ? getSendFailure(sendError.error) : null), [sendError]);

  useEffect(() => getMessagesClients()?.chatClient.openThread(threadKey), [threadKey]);

  // The wait of the rate limit ended.
  useEffect(() => {
    if (!sendFailure?.retryAfterMilliseconds) {
      return;
    }

    const clearTimer = setTimeout(
      () => getMessagesClients()?.chatClient.clearSendError(threadKey),
      sendFailure.retryAfterMilliseconds,
    );

    return () => clearTimeout(clearTimer);
  }, [sendFailure, threadKey]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    getMessagesClients()?.chatClient.sendDraft(threadKey);
  }

  return (
    <MessageConversation
      draft={composer.draft}
      headerAction={headerAction}
      emptyContent={<ChatPlaceholder chatThread={chatThread} threadKey={threadKey} />}
      isReadOnly={isReadOnly || chatThread?.state.status === "failed"}
      isSending={composer.isSending}
      layout={layout}
      listHeader={chatThread ? <OlderMessages chatThread={chatThread} threadKey={threadKey} /> : null}
      maxDraftLength={MAX_CHAT_MESSAGE_LENGTH}
      messages={messages}
      notice={
        <>
          {isConnected ? null : (
            <ConversationNotice>Reconectando... As mensagens novas podem demorar a aparecer.</ConversationNotice>
          )}
          {sendFailure ? (
            <ConversationNotice
              isError
              onDismiss={() => getMessagesClients()?.chatClient.clearSendError(threadKey)}
            >
              {sendFailure.message}
            </ConversationNotice>
          ) : null}
        </>
      }
      onAuthorSelect={onAuthorSelect}
      onBack={onBack}
      onDraftChange={(draft) => getMessagesClients()?.chatClient.setDraft(threadKey, draft)}
      onSubmit={handleSubmit}
      showChatBackground={showChatBackground}
      thread={thread}
    />
  );
}

function ChatPlaceholder({
  chatThread,
  threadKey,
}: Readonly<{ chatThread: ChatThread | undefined; threadKey: ChatThreadKey }>) {
  const { status } = chatThread?.state ?? { status: "loading" };

  if (chatThread?.state.status === "failed") {
    return (
      <ConversationPlaceholder
        onRetry={() => getMessagesClients()?.chatClient.reloadThread(threadKey)}
        role="alert"
      >
        {getChatFailureMessage(chatThread.state.error)}
      </ConversationPlaceholder>
    );
  }

  return (
    <ConversationPlaceholder role="status">
      {status === "loading" ? "Carregando..." : "Ainda não há mensagens. Escreva a primeira!"}
    </ConversationPlaceholder>
  );
}

function OlderMessages({
  chatThread: { messages, nextBefore, olderMessagesStatus },
  threadKey,
}: Readonly<{ chatThread: ChatThread; threadKey: ChatThreadKey }>) {
  if (!nextBefore) {
    return null;
  }

  if (messages.length >= MAX_THREAD_MESSAGES) {
    return (
      <p className="mb-3 text-center text-xs font-bold text-[var(--homepage-panel-text-muted)]">
        Só as {MAX_THREAD_MESSAGES} mensagens mais recentes aparecem aqui.
      </p>
    );
  }

  return (
    <div className="mb-3 flex flex-col items-center gap-2">
      {olderMessagesStatus === "failed" ? (
        <p className="text-xs font-bold text-destructive" role="alert">
          Não foi possível carregar as mensagens anteriores.
        </p>
      ) : null}
      <Button
        className="rounded-full px-4 py-2 text-xs font-black"
        disabled={olderMessagesStatus === "loading"}
        onClick={() => getMessagesClients()?.chatClient.loadOlderMessages(threadKey)}
        variant="secondary"
      >
        {{
          failed: "Tentar novamente",
          idle: "Carregar mensagens anteriores",
          loading: "Carregando...",
        }[olderMessagesStatus]}
      </Button>
    </div>
  );
}
