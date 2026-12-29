"use client";

import { ChevronLeft } from "lucide-react";
import { memo, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { getLocalDateValue } from "@/components/messages/message-dates";
import { MessageBubble } from "@/components/messages/MessageBubble";
import { MessageComposer } from "@/components/messages/MessageComposer";
import { MessageThreadAvatar } from "@/components/messages/MessageThreadAvatar";
import type { MessageCategory } from "@/components/messages/messages-data";
import { isSameAuthor, type MessageItemView, type MessageThreadView } from "@/components/messages/messages-view";
import { Button } from "@/components/ui/Button";
import type { ChatPlayer } from "@/lib/chat-api";
import { cn } from "@/lib/cn";

/** Closer than this to the end of the list, the player is reading the newest messages. */
const LIST_END_DISTANCE_PIXELS = 80;

type MessageListPosition = {
  firstMessageId: string | undefined;
  lastMessageId: string | undefined;
  scrollHeight: number;
  threadId: string;
};

export function MessageConversation({
  draft,
  emptyContent,
  headerAction,
  isReadOnly = false,
  isSending,
  layout = "page",
  listHeader,
  maxDraftLength,
  messages,
  notice,
  onAuthorSelect,
  onBack,
  onDraftChange,
  onSubmit,
  renderMessageAction,
  showChatBackground,
  thread,
}: Readonly<{
  draft: string;
  /** Shown instead of the list when there are no messages. */
  emptyContent?: ReactNode;
  headerAction?: ReactNode;
  isReadOnly?: boolean;
  isSending?: boolean;
  layout?: "floating" | "page";
  /** Shown above the first message. */
  listHeader?: ReactNode;
  maxDraftLength?: number;
  messages: MessageItemView[];
  /** Shown above the composer. */
  notice?: ReactNode;
  /** Must not change between renders, like `renderMessageAction`: a long list is not rendered on every key. */
  onAuthorSelect?: (author: ChatPlayer) => void;
  /** Goes back to the list of conversations, on the screens where it does not fit. */
  onBack?: () => void;
  onDraftChange: (draft: string) => void;
  onSubmit: Parameters<typeof MessageComposer>[0]["onSubmit"];
  renderMessageAction?: (message: MessageItemView) => ReactNode;
  showChatBackground: boolean;
  thread: MessageThreadView;
}>) {
  const messageListRef = useRef<HTMLDivElement>(null);
  const isAtListEndRef = useRef(true);
  const listPositionRef = useRef<MessageListPosition | null>(null);
  const [activeMessageDate, setActiveMessageDate] = useState(
    messages[messages.length - 1]?.sentAtDate ?? getLocalDateValue(new Date()),
  );
  const activeMessageDateLabel = formatMessageDateLabel(activeMessageDate);

  const updateActiveMessageDate = useCallback(() => {
    const messageList = messageListRef.current;

    if (!messageList) {
      return;
    }

    const messageElements = Array.from(
      messageList.querySelectorAll<HTMLElement>("[data-message-date]"),
    );
    const messageListTop = messageList.getBoundingClientRect().top;
    const referenceTop = messageListTop + 64;
    let nextActiveMessageDate = messageElements[0]?.dataset.messageDate;

    for (const messageElement of messageElements) {
      const messageElementTop = messageElement.getBoundingClientRect().top;

      if (messageElementTop <= referenceTop) {
        nextActiveMessageDate =
          messageElement.dataset.messageDate ?? nextActiveMessageDate;
      } else {
        break;
      }
    }

    if (nextActiveMessageDate) {
      setActiveMessageDate(nextActiveMessageDate);
    }
  }, []);

  function handleListScroll() {
    const messageList = messageListRef.current;

    if (messageList) {
      isAtListEndRef.current =
        messageList.scrollHeight - messageList.scrollTop - messageList.clientHeight < LIST_END_DISTANCE_PIXELS;
    }

    updateActiveMessageDate();
  }

  // Before the paint, so that the messages do not jump.
  useLayoutEffect(() => {
    const messageList = messageListRef.current;

    if (!messageList) {
      return;
    }

    const firstMessageId = messages[0]?.id;
    const lastMessage = messages.at(-1);
    const previousPosition = listPositionRef.current;
    const isOtherThread = previousPosition?.threadId !== thread.id;

    if (isOtherThread || previousPosition.lastMessageId !== lastMessage?.id) {
      // A new message does not take away the player who is reading the old ones.
      if (isOtherThread || isAtListEndRef.current || lastMessage?.isOwn) {
        messageList.scrollTop = messageList.scrollHeight;
        isAtListEndRef.current = true;
      }
    } else if (previousPosition.firstMessageId !== firstMessageId) {
      // Older messages were added above: the one that the player was reading stays in its place.
      messageList.scrollTop += messageList.scrollHeight - previousPosition.scrollHeight;
    }

    listPositionRef.current = {
      firstMessageId,
      lastMessageId: lastMessage?.id,
      scrollHeight: messageList.scrollHeight,
      threadId: thread.id,
    };
    window.requestAnimationFrame(updateActiveMessageDate);
  }, [messages, thread.id, updateActiveMessageDate]);

  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden border border-[var(--homepage-panel-divider)] bg-[linear-gradient(180deg,#ffffff_0%,var(--homepage-panel-surface-subtle)_100%)] shadow-[0_12px_28px_rgba(73,54,20,0.09)]",
        layout === "floating"
          ? "h-full rounded-[18px]"
          : "h-[700px] max-h-[700px] rounded-[22px]",
      )}
    >
      <header className={cn(
        "flex items-center justify-between gap-4 border-b border-[var(--homepage-panel-divider)] bg-white/90",
        layout === "floating" ? "px-3 py-2" : "px-4 py-3",
      )}>
        <div className="flex min-w-0 items-center gap-3">
          {onBack ? (
            <Button
              aria-label="Voltar para as conversas"
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--homepage-panel-surface-subtle)]",
                layout === "floating" ? "sm:hidden" : "lg:hidden",
              )}
              onClick={onBack}
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
          ) : null}
          <MessageThreadAvatar
            className={layout === "floating" ? "h-9 w-9" : undefined}
            thread={thread}
          />
          <div className="min-w-0">
            <h2 className={cn(
              "truncate font-black text-[var(--homepage-panel-text-strong)]",
              layout === "floating" ? "text-sm" : "text-base",
            )}>
              {thread.title}
            </h2>
            <p className="flex items-center gap-2 truncate text-xs font-bold text-[var(--homepage-panel-text-muted)]">
              {thread.subtitle}
            </p>
          </div>
        </div>
        {headerAction}
      </header>

      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]",
          layout === "floating" ? "p-3" : "p-4",
          showChatBackground
            ? "bg-[linear-gradient(180deg,rgba(238,248,208,0.56)_0%,rgba(255,255,255,0.68)_100%),url('/images/chat/background.png')] bg-cover bg-center"
            : "bg-[linear-gradient(180deg,rgba(238,248,208,0.42)_0%,rgba(255,255,255,0.6)_100%)]",
        )}
        onScroll={handleListScroll}
        ref={messageListRef}
      >
        {messages.length === 0 && emptyContent ? emptyContent : (
          <>
            {listHeader}
            <div className="pointer-events-none sticky top-0 z-20 mb-3 flex justify-center">
              <span className="rounded-full border border-[var(--homepage-panel-divider)] bg-white px-4 py-1.5 text-xs font-black uppercase tracking-[0.12em] text-[var(--homepage-panel-text-muted)] shadow-[0_8px_18px_rgba(73,54,20,0.12)]">
                {activeMessageDateLabel}
              </span>
            </div>
            <MessageEntries
              messageCategory={thread.category}
              messages={messages}
              onAuthorSelect={onAuthorSelect}
              renderMessageAction={renderMessageAction}
            />
          </>
        )}
      </div>

      {notice}

      <MessageComposer
        disabled={isReadOnly || thread.category === "system"}
        draft={draft}
        isSending={isSending}
        layout={layout}
        maxLength={maxDraftLength}
        onDraftChange={onDraftChange}
        onSubmit={onSubmit}
      />
    </section>
  );
}

const MessageEntries = memo(function MessageEntries({
  messageCategory,
  messages,
  onAuthorSelect,
  renderMessageAction,
}: Readonly<{
  messageCategory: MessageCategory;
  messages: MessageItemView[];
  onAuthorSelect?: (author: ChatPlayer) => void;
  renderMessageAction?: (message: MessageItemView) => ReactNode;
}>) {
  return messages.map((message, messageIndex) => {
    const previousMessage = messages[messageIndex - 1];
    const messageDate = message.sentAtDate ?? getLocalDateValue(new Date());
    const previousMessageDate = previousMessage?.sentAtDate;
    const shouldShowDateSeparator = messageDate !== previousMessageDate;
    const isGroupedWithPrevious =
      messageCategory !== "system" &&
      !shouldShowDateSeparator &&
      previousMessage !== undefined &&
      isSameAuthor(previousMessage, message);

    return (
      <div
        className={cn(
          "space-y-3",
          messageIndex === 0
            ? "mt-0"
            : isGroupedWithPrevious
              ? "mt-0.5"
              : "mt-3",
        )}
        data-message-date={messageDate}
        key={message.id}
      >
        {shouldShowDateSeparator ? (
          <div className="flex justify-center">
            <span className="rounded-full border border-[var(--homepage-panel-divider)] bg-white/86 px-4 py-1.5 text-xs font-black uppercase tracking-[0.12em] text-[var(--homepage-panel-text-muted)] shadow-[0_8px_18px_rgba(73,54,20,0.1)]">
              {formatMessageDateLabel(messageDate)}
            </span>
          </div>
        ) : null}
        <MessageBubble
          action={renderMessageAction?.(message)}
          colorAuthorName={messageCategory === "club" || messageCategory === "global"}
          isGroupedWithPrevious={isGroupedWithPrevious}
          message={message}
          messageCategory={messageCategory}
          onAuthorSelect={onAuthorSelect}
        />
      </div>
    );
  });
});

function formatMessageDateLabel(dateValue: string) {
  const messageDate = createLocalDate(dateValue);
  const today = new Date();
  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diffDays = Math.floor(
    (todayDate.getTime() - messageDate.getTime()) / 86_400_000,
  );

  if (diffDays === 0) {
    return "Hoje";
  }

  if (diffDays === 1) {
    return "Ontem";
  }

  if (diffDays > 1 && diffDays <= 7) {
    return formatWeekdayName(messageDate);
  }

  return formatExactDate(messageDate);
}

function formatWeekdayName(date: Date) {
  const weekdayName = new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(date);

  return weekdayName.charAt(0).toUpperCase() + weekdayName.slice(1);
}

function formatExactDate(date: Date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();

  return `${day}/${month}/${year}`;
}

function createLocalDate(dateValue: string) {
  const [year = "0", month = "1", day = "1"] = dateValue.split("-");

  return new Date(Number(year), Number(month) - 1, Number(day));
}
