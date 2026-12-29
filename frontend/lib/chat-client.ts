import {
  EMPTY_CHAT_COMPOSER,
  INITIAL_CHAT_STATE,
  useChatStore,
  type ChatComposer,
  type ChatThread,
} from "../stores/chatStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { ApiError } from "./api-client.ts";
import {
  getPrivateThreadKey,
  getPrivateThreadPlayerId,
  isChatMessage,
  type ChatApi,
  type ChatHistoryPage,
  type ChatMessage,
  type ChatThreadKey,
  type PrivateChatMessage,
  type PrivateConversation,
} from "./chat-api.ts";
import { getServerListFailure } from "./server-list.ts";
import type { GameSocketClient } from "./socket-client.ts";

const HISTORY_PAGE_MESSAGES = 50;

/** The most messages of a chat that are kept, so that a long history does not freeze the screen. */
export const MAX_THREAD_MESSAGES = 500;

/**
 * The server checks the session after it accepts the connection, and only then the player is in the rooms of
 * the chats. What was sent until that moment is not received, so it is loaded some time after the connection.
 */
export const RESYNC_DELAY_MILLISECONDS = 1_500;

const LOADING_THREAD: ChatThread = {
  messages: [],
  nextBefore: null,
  olderMessagesStatus: "idle",
  state: { status: "loading" },
};

type CreateChatClientOptions = {
  api: ChatApi;
  /** A message is read only when the page is on the screen. */
  isPageVisible: () => boolean;
  socketClient: Pick<GameSocketClient, "on">;
};

function isAccessRefused(error: unknown): boolean {
  return error instanceof ApiError && [403, 404].includes(error.status);
}

/** Without repeated messages. The ones of `newerMessages` replace the others. */
function mergeMessages(olderMessages: ChatMessage[], newerMessages: ChatMessage[]): ChatMessage[] {
  const messageById = new Map([...olderMessages, ...newerMessages].map((message) => [message.id, message]));

  // The sort is stable: the order of the server is kept in the same millisecond.
  return [...messageById.values()].sort(
    (firstMessage, secondMessage) => Date.parse(firstMessage.createdAt) - Date.parse(secondMessage.createdAt),
  );
}

/** Any message can be the cursor of the older ones, so the dropped messages can be loaded again. */
function limitMessages(thread: ChatThread): ChatThread {
  if (thread.messages.length <= MAX_THREAD_MESSAGES) {
    return thread;
  }

  const messages = thread.messages.slice(-MAX_THREAD_MESSAGES);

  return { ...thread, messages, nextBefore: messages[0].id };
}

/**
 * Puts the newest page in the thread. The page is the truth for the time that it covers: from its oldest message
 * on, or everything when there are no older ones (`nextBefore` is `null`). What happens to a message of the
 * thread that is not in the page:
 *
 * - Older than the page: it stays only when the oldest message of the page is in the thread. Otherwise some
 *   between them may be missing, and they are loaded again page by page.
 * - In that time, and in the thread when the page was asked (`knownMessageIds`): it was deleted, so it goes away.
 *   The server saves a message before it sends it, so the page would have it.
 * - In that time, but added after the page was asked: it stays, because the server may have read the page before
 *   the message existed. If it was deleted meanwhile, it goes away the next time.
 */
function applyNewestPage(thread: ChatThread, page: ChatHistoryPage, knownMessageIds: string[]): ChatThread {
  const oldestPageMessage = page.nextBefore ? page.messages[0] : undefined;
  // By position and not by date: messages of the same millisecond can be on both sides of the start of the page.
  const oldestPageMessageIndex =
    oldestPageMessage && thread.state.status === "ready"
      ? thread.messages.findIndex(({ id }) => id === oldestPageMessage.id)
      : -1;
  const isContinuous = oldestPageMessageIndex !== -1;
  const olderMessages = isContinuous ? thread.messages.slice(0, oldestPageMessageIndex) : [];

  const oldestTimestamp = oldestPageMessage ? Date.parse(oldestPageMessage.createdAt) : 0;
  const answeredMessageIds = new Set([...knownMessageIds, ...page.messages.map(({ id }) => id)]);
  const receivedMessages = thread.messages
    .slice(olderMessages.length)
    .filter(({ createdAt, id }) => !answeredMessageIds.has(id) && Date.parse(createdAt) >= oldestTimestamp);

  const messages = mergeMessages([...olderMessages, ...page.messages], receivedMessages);

  return isContinuous
    ? limitMessages({ ...thread, messages })
    : { messages, nextBefore: page.nextBefore, olderMessagesStatus: "idle", state: { status: "ready" } };
}

function setThread(threadKey: ChatThreadKey, thread: ChatThread) {
  useChatStore.setState(({ threads }) => ({ threads: { ...threads, [threadKey]: thread } }));
}

function getComposer(threadKey: ChatThreadKey): ChatComposer {
  return useChatStore.getState().composers[threadKey] ?? EMPTY_CHAT_COMPOSER;
}

function updateComposer(threadKey: ChatThreadKey, changes: Partial<ChatComposer>) {
  const composer = { ...getComposer(threadKey), ...changes };
  useChatStore.setState(({ composers }) => ({ composers: { ...composers, [threadKey]: composer } }));
}

function getConversations(): PrivateConversation[] {
  const { conversations } = useChatStore.getState();

  return conversations.status === "ready" ? conversations.items : [];
}

function updateConversation(playerId: string, changes: Partial<PrivateConversation>) {
  if (useChatStore.getState().conversations.status !== "ready") {
    return;
  }

  useChatStore.setState({
    conversations: {
      items: getConversations().map((conversation) =>
        conversation.player.id === playerId ? { ...conversation, ...changes } : conversation,
      ),
      status: "ready",
    },
  });
}

/** Keeps the chat store equal to the server between `start()` and `stop()`, and sends the messages. */
export function createChatClient({ api, isPageVisible, socketClient }: CreateChatClientOptions) {
  // The same chat can be open twice: in the page and in the floating chat.
  const openThreadCounts = new Map<ChatThreadKey, number>();
  // Only the answer of the last request is used.
  const threadRequests = new Map<ChatThreadKey, symbol>();
  const playerIdsBeingRead = new Set<string>();
  let conversationsRequest: symbol | null = null;
  let run: AbortController | null = null;
  let removeListeners: (() => void) | null = null;
  let resyncTimer: ReturnType<typeof setTimeout> | undefined;

  function getOpenThreadKeys(): ChatThreadKey[] {
    return [...openThreadCounts.keys()];
  }

  function isOnScreen(threadKey: ChatThreadKey): boolean {
    return openThreadCounts.has(threadKey) && isPageVisible();
  }

  async function loadOwnPlayer(signal: AbortSignal): Promise<void> {
    const ownPlayer = await api.getOwnPlayer(signal);

    if (!signal.aborted) {
      useChatStore.setState({ ownPlayer });
    }
  }

  async function loadConversations(): Promise<void> {
    if (!run) {
      return;
    }

    const { signal } = run;
    const request = Symbol("conversations");
    conversationsRequest = request;

    try {
      const [items] = await Promise.all([
        api.getPrivateConversations(signal),
        useChatStore.getState().ownPlayer ? undefined : loadOwnPlayer(signal),
      ]);

      if (conversationsRequest === request) {
        conversationsRequest = null;
        useChatStore.setState({ conversations: { items, status: "ready" } });
        markOpenConversationsAsRead();
      }
    } catch (error) {
      if (conversationsRequest === request) {
        conversationsRequest = null;

        // The known ones stay on the screen.
        if (useChatStore.getState().conversations.status !== "ready") {
          useChatStore.setState({
            conversations: {
              failure: getServerListFailure(error, "Não foi possível carregar as conversas."),
              status: "failed",
            },
          });
        }
      }
    }
  }

  async function loadThread(threadKey: ChatThreadKey): Promise<void> {
    if (!run) {
      return;
    }

    const { signal } = run;
    const request = Symbol(threadKey);
    const { ownPlayer, threads } = useChatStore.getState();
    const knownThread = threads[threadKey];
    const knownMessageIds = (knownThread?.messages ?? []).map(({ id }) => id);

    threadRequests.set(threadKey, request);

    if (knownThread?.state.status !== "ready") {
      setThread(threadKey, { ...LOADING_THREAD, messages: knownThread?.messages ?? [] });
    }

    try {
      const [page] = await Promise.all([
        api.getHistory(threadKey, { limit: HISTORY_PAGE_MESSAGES, signal }),
        // The name of the club can have changed since the last time.
        ownPlayer && threadKey !== "club" ? undefined : loadOwnPlayer(signal),
      ]);

      if (threadRequests.get(threadKey) === request) {
        threadRequests.delete(threadKey);
        setThread(
          threadKey,
          applyNewestPage(useChatStore.getState().threads[threadKey] ?? LOADING_THREAD, page, knownMessageIds),
        );
        markThreadAsRead(threadKey);
      }
    } catch (error) {
      if (threadRequests.get(threadKey) === request) {
        threadRequests.delete(threadKey);
        const thread = useChatStore.getState().threads[threadKey] ?? LOADING_THREAD;

        if (isAccessRefused(error)) {
          // For example, the player left the club.
          setThread(threadKey, { ...LOADING_THREAD, state: { error, status: "failed" } });
        } else if (thread.state.status !== "ready") {
          // Otherwise the known messages stay on the screen.
          setThread(threadKey, { ...thread, state: { error, status: "failed" } });
        }
      }
    }
  }

  async function loadOlderMessages(threadKey: ChatThreadKey): Promise<void> {
    const thread = useChatStore.getState().threads[threadKey];

    if (
      !run ||
      !thread?.nextBefore ||
      thread.olderMessagesStatus === "loading" ||
      thread.messages.length >= MAX_THREAD_MESSAGES
    ) {
      return;
    }

    const { signal } = run;
    const { nextBefore } = thread;

    setThread(threadKey, { ...thread, olderMessagesStatus: "loading" });

    const page = await api
      .getHistory(threadKey, {
        before: nextBefore,
        limit: Math.min(HISTORY_PAGE_MESSAGES, MAX_THREAD_MESSAGES - thread.messages.length),
        signal,
      })
      .catch(() => null);
    const currentThread = useChatStore.getState().threads[threadKey];

    // The thread may have been replaced meanwhile: this page is not the next one of the new messages.
    if (signal.aborted || currentThread?.nextBefore !== nextBefore) {
      return;
    }

    setThread(
      threadKey,
      page
        ? limitMessages({
          ...currentThread,
          messages: mergeMessages(page.messages, currentThread.messages),
          nextBefore: page.nextBefore,
          olderMessagesStatus: "idle",
        })
        : { ...currentThread, olderMessagesStatus: "failed" },
    );
  }

  function markThreadAsRead(threadKey: ChatThreadKey) {
    const playerId = getPrivateThreadPlayerId(threadKey);

    if (playerId !== null) {
      void markConversationAsRead(playerId);
    }
  }

  function markOpenConversationsAsRead() {
    getOpenThreadKeys().forEach(markThreadAsRead);
  }

  /** Marks what the player sent, when it is on the screen and there is something to mark. */
  async function markConversationAsRead(playerId: string): Promise<void> {
    const threadKey = getPrivateThreadKey(playerId);
    const thread = useChatStore.getState().threads[threadKey];

    if (!run || thread?.state.status !== "ready" || !isOnScreen(threadKey) || playerIdsBeingRead.has(playerId)) {
      return;
    }

    const isUnread = (message: ChatMessage) =>
      message.scope === "private" && message.sender.id === playerId && message.readAt === null;
    const unreadMessageIds = thread.messages.filter(isUnread).map(({ id }) => id);
    const conversation = getConversations().find(({ player }) => player.id === playerId);

    if (unreadMessageIds.length === 0 && !conversation?.unreadCount) {
      return;
    }

    const { signal } = run;
    playerIdsBeingRead.add(playerId);

    const isMarked = await api.markConversationAsRead(playerId, signal).then(() => true, () => false);

    if (signal.aborted) {
      return;
    }

    playerIdsBeingRead.delete(playerId);

    // After a failure it is tried again when the next message arrives, or when the chat is opened again.
    if (!isMarked) {
      return;
    }

    const currentThread = useChatStore.getState().threads[threadKey];
    const readAt = new Date().toISOString();
    const messages = (currentThread?.messages ?? []).map((message) =>
      unreadMessageIds.includes(message.id) ? { ...message, readAt } : message,
    );

    if (currentThread) {
      setThread(threadKey, { ...currentThread, messages });
    }

    updateConversation(playerId, { unreadCount: messages.filter(isUnread).length });
    // For the messages that arrived meanwhile.
    void markConversationAsRead(playerId);
  }

  function addToThread(threadKey: ChatThreadKey, message: ChatMessage) {
    const thread = useChatStore.getState().threads[threadKey];

    if (thread) {
      setThread(threadKey, limitMessages({ ...thread, messages: mergeMessages(thread.messages, [message]) }));
    }
  }

  function addToConversations(message: PrivateChatMessage) {
    const { conversations, ownPlayer } = useChatStore.getState();

    // Without them, who the other player is and the unread count come from the server.
    if (!ownPlayer || conversations.status !== "ready") {
      void loadConversations();
      return;
    }

    const isOwn = message.sender.id === ownPlayer.id;
    const playerId = isOwn ? message.recipientPlayerId : message.sender.id;
    const conversation = conversations.items.find(({ player }) => player.id === playerId);
    const player = isOwn ? conversation?.player : message.sender;
    const isLate = conversation && Date.parse(conversation.lastMessage.createdAt) > Date.parse(message.createdAt);

    if (conversation?.lastMessage.id === message.id || (isOwn && isLate)) {
      return;
    }

    // The answer on the way may not have this message, and a sent message does not have the other player.
    if (conversationsRequest || !player || isLate) {
      void loadConversations();
    }

    if (!player || isLate) {
      return;
    }

    const isUnread = !isOwn && !isOnScreen(getPrivateThreadKey(playerId));

    useChatStore.setState({
      conversations: {
        items: [
          {
            lastMessage: {
              body: message.body,
              createdAt: message.createdAt,
              id: message.id,
              senderPlayerId: message.sender.id,
            },
            player,
            unreadCount: (conversation?.unreadCount ?? 0) + (isUnread ? 1 : 0),
          },
          ...conversations.items.filter((otherConversation) => otherConversation !== conversation),
        ],
        status: "ready",
      },
    });
  }

  function addPrivateMessage(message: PrivateChatMessage) {
    const senderThreadKey = getPrivateThreadKey(message.sender.id);

    // Only the chat with the other player exists, so there is no need to know which of the two it is.
    addToThread(senderThreadKey, message);
    addToThread(getPrivateThreadKey(message.recipientPlayerId), message);
    addToConversations(message);

    if (!openThreadCounts.has(senderThreadKey)) {
      return;
    }

    void markConversationAsRead(message.sender.id);

    // No event tells that the other player read the messages. Who answers has probably read them.
    const hasUnreadOwnMessage = useChatStore
      .getState()
      .threads[senderThreadKey]?.messages.some(
        (threadMessage) =>
          threadMessage.scope === "private" &&
          threadMessage.sender.id !== message.sender.id &&
          threadMessage.readAt === null,
      );

    if (hasUnreadOwnMessage) {
      void loadThread(senderThreadKey);
    }
  }

  function addMessage(message: ChatMessage) {
    switch (message.scope) {
    case "global":
      addToThread("global", message);
      return;

    case "club": {
      const clubMessages = useChatStore.getState().threads.club?.messages ?? [];
      const isOtherClub = clubMessages.some(
        (clubMessage) => clubMessage.scope === "club" && clubMessage.clubId !== message.clubId,
      );

      if (isOtherClub) {
        // The player changed club: the messages of the other one do not belong here.
        setThread("club", LOADING_THREAD);
        void loadThread("club");
      } else {
        addToThread("club", message);
      }
      return;
    }

    case "private":
      addPrivateMessage(message);
    }
  }

  function handleMessageEvent(message: unknown) {
    if (isChatMessage(message)) {
      addMessage(message);
    }
  }

  /** Loads again what may have changed while there was no connection. */
  function resync() {
    // The closed ones are loaded when they are opened again.
    useChatStore.setState(({ threads }) => ({
      threads: Object.fromEntries(
        Object.entries(threads).filter(([threadKey]) => openThreadCounts.has(threadKey as ChatThreadKey)),
      ),
    }));
    void loadConversations();
    getOpenThreadKeys().forEach((threadKey) => void loadThread(threadKey));
  }

  function handleConnection(isConnected: boolean) {
    clearTimeout(resyncTimer);

    if (isConnected) {
      resyncTimer = setTimeout(resync, RESYNC_DELAY_MILLISECONDS);
    }
  }

  function start(): void {
    if (run) {
      return;
    }

    run = new AbortController();

    const removers = [
      socketClient.on("chat:club:message", handleMessageEvent),
      socketClient.on("chat:global:message", handleMessageEvent),
      socketClient.on("chat:private:message", handleMessageEvent),
      useSocketConnectionStore.subscribe(({ status }, previousConnection) => {
        if (status !== previousConnection.status) {
          handleConnection(status === "connected");
        }
      }),
    ];

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", markOpenConversationsAsRead);
    }

    removeListeners = () => {
      removers.forEach((removeListener) => removeListener());

      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", markOpenConversationsAsRead);
      }
    };

    void loadConversations();
    getOpenThreadKeys().forEach((threadKey) => void loadThread(threadKey));
    handleConnection(useSocketConnectionStore.getState().status === "connected");
  }

  function stop(): void {
    run?.abort();
    run = null;
    removeListeners?.();
    removeListeners = null;
    clearTimeout(resyncTimer);
    conversationsRequest = null;
    threadRequests.clear();
    playerIdsBeingRead.clear();
    // Another account may log in without a reload.
    useChatStore.setState(INITIAL_CHAT_STATE);
  }

  /** Loads the chat and keeps it updated. Returns the function that closes it. */
  function openThread(threadKey: ChatThreadKey): () => void {
    openThreadCounts.set(threadKey, (openThreadCounts.get(threadKey) ?? 0) + 1);
    void loadThread(threadKey);

    return () => {
      const openThreadCount = (openThreadCounts.get(threadKey) ?? 0) - 1;

      if (openThreadCount > 0) {
        openThreadCounts.set(threadKey, openThreadCount);
      } else {
        openThreadCounts.delete(threadKey);
      }
    };
  }

  /** Sends the draft of the chat. After a failure the text goes back to the draft. */
  async function sendDraft(threadKey: ChatThreadKey): Promise<void> {
    const { draft, isSending } = getComposer(threadKey);
    const body = draft.trim();

    if (!run || isSending || body.length === 0) {
      return;
    }

    const { signal } = run;
    updateComposer(threadKey, { draft: "", isSending: true, sendError: null });

    try {
      const message = await api.sendMessage(threadKey, body, signal);

      if (signal.aborted) {
        return;
      }

      updateComposer(threadKey, { isSending: false });

      if (message) {
        // The socket sends it too, but there may be no connection.
        addMessage(message);
      } else {
        void loadThread(threadKey);
      }
    } catch (error) {
      if (!signal.aborted) {
        const { draft: newDraft } = getComposer(threadKey);

        updateComposer(threadKey, {
          draft: newDraft ? `${body}\n${newDraft}` : body,
          isSending: false,
          sendError: { error },
        });
      }
    }
  }

  return {
    clearSendError: (threadKey: ChatThreadKey) => updateComposer(threadKey, { sendError: null }),
    loadOlderMessages: (threadKey: ChatThreadKey) => void loadOlderMessages(threadKey),
    openThread,
    reloadConversations: () => {
      useChatStore.setState({ conversations: { status: "loading" } });
      void loadConversations();
    },
    reloadThread: (threadKey: ChatThreadKey) => void loadThread(threadKey),
    sendDraft: (threadKey: ChatThreadKey) => void sendDraft(threadKey),
    setDraft: (threadKey: ChatThreadKey, draft: string) => updateComposer(threadKey, { draft }),
    start,
    stop,
  };
}

export type ChatClient = ReturnType<typeof createChatClient>;
