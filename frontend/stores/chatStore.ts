import { create } from "zustand";

import type { ChatMessage, ChatThreadKey, OwnPlayer, PrivateConversation } from "../lib/chat-api.ts";
import type { ServerList } from "../lib/server-list.ts";

export type ChatThread = {
  /** From the oldest one to the newest one, without gaps. */
  messages: ChatMessage[];
  /** `before` of the page with older messages, or `null` when there is none. */
  nextBefore: string | null;
  olderMessagesStatus: "failed" | "idle" | "loading";
  /** With `failed`, why there are no messages to show. */
  state: { error: unknown; status: "failed" } | { status: "loading" } | { status: "ready" };
};

/** What the player is writing. It is kept when the chat closes. */
export type ChatComposer = {
  draft: string;
  isSending: boolean;
  /** Why the last message was refused. The text is in `components/messages/messages-view.ts`. */
  sendError: { error: unknown } | null;
};

export type ChatState = {
  composers: Partial<Record<ChatThreadKey, ChatComposer>>;
  /** From the one with the newest message to the oldest one. */
  conversations: ServerList<PrivateConversation>;
  ownPlayer: OwnPlayer | null;
  threads: Partial<Record<ChatThreadKey, ChatThread>>;
};

export const EMPTY_CHAT_COMPOSER: ChatComposer = { draft: "", isSending: false, sendError: null };

export const INITIAL_CHAT_STATE: ChatState = {
  composers: {},
  conversations: { status: "loading" },
  ownPlayer: null,
  threads: {},
};

/** Only `lib/chat-client.ts` writes here. */
export const useChatStore = create<ChatState>(() => INITIAL_CHAT_STATE);
