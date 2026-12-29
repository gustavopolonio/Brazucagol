import type { createApiClient } from "./api-client.ts";
import { isDateText, readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

const REQUEST_TIMEOUT_MILLISECONDS = 8_000;

/** The longest message that the server accepts. */
export const MAX_CHAT_MESSAGE_LENGTH = 500;

/** The types mirror `backend/src/types/chat.types.ts` by hand, only with the used fields. */
export type ChatClub = { logoUrl: string | null; name: string };

export type ChatPlayer = {
  club: ChatClub | null;
  id: string;
  /** The messages of a deleted player are kept, with a placeholder for the name. */
  isDeleted: boolean;
  name: string;
};

type ChatMessageBase = {
  body: string;
  createdAt: string;
  id: string;
  sender: ChatPlayer;
};

export type GlobalChatMessage = ChatMessageBase & { scope: "global" };

export type ClubChatMessage = ChatMessageBase & { clubId: string; scope: "club" };

export type PrivateChatMessage = ChatMessageBase & {
  readAt: string | null;
  recipientPlayerId: string;
  scope: "private";
};

export type ChatMessage = ClubChatMessage | GlobalChatMessage | PrivateChatMessage;

/** A private chat is named after the other player. */
export type ChatThreadKey = "club" | "global" | `private:${string}`;

export type ChatHistoryPage = {
  /** From the oldest message to the newest one. */
  messages: ChatMessage[];
  /** `before` of the page with older messages, or `null` when there is none. */
  nextBefore: string | null;
};

export type PrivateConversation = {
  lastMessage: { body: string; createdAt: string; id: string; senderPlayerId: string };
  player: ChatPlayer;
  unreadCount: number;
};

/** The logged in player, from `GET /players/me`. */
export type OwnPlayer = { club: ChatClub | null; id: string };

function isClub(value: unknown): value is ChatClub {
  const club = value as Unverified<ChatClub>;

  return typeof club?.name === "string" && (club.logoUrl === null || typeof club.logoUrl === "string");
}

function isChatPlayer(value: unknown): value is ChatPlayer {
  const player = value as Unverified<ChatPlayer>;

  return (
    typeof player?.id === "string" &&
    typeof player.name === "string" &&
    typeof player.isDeleted === "boolean" &&
    (player.club === null || isClub(player.club))
  );
}

/** For the API and for the socket events: neither is checked by the types. */
export function isChatMessage(value: unknown): value is ChatMessage {
  const message = value as Unverified<
    Omit<ClubChatMessage, "scope"> & Omit<PrivateChatMessage, "scope"> & { scope: string }
  >;

  if (
    typeof message?.id !== "string" ||
    typeof message.body !== "string" ||
    !isDateText(message.createdAt) ||
    !isChatPlayer(message.sender)
  ) {
    return false;
  }

  switch (message.scope) {
  case "global":
    return true;

  case "club":
    return typeof message.clubId === "string";

  case "private":
    return typeof message.recipientPlayerId === "string" && (message.readAt === null || isDateText(message.readAt));

  default:
    return false;
  }
}

function isPrivateConversation(value: unknown): value is PrivateConversation {
  const conversation = value as Unverified<PrivateConversation>;
  const lastMessage = conversation?.lastMessage as Unverified<PrivateConversation["lastMessage"]>;

  return (
    isChatPlayer(conversation?.player) &&
    Number.isInteger(conversation?.unreadCount) &&
    typeof lastMessage?.id === "string" &&
    typeof lastMessage.body === "string" &&
    typeof lastMessage.senderPlayerId === "string" &&
    isDateText(lastMessage.createdAt)
  );
}

export function getPrivateThreadKey(playerId: string): ChatThreadKey {
  return `private:${playerId}`;
}

/** The other player of a private chat, or `null` for the other chats. */
export function getPrivateThreadPlayerId(threadKey: ChatThreadKey): string | null {
  return threadKey.startsWith("private:") ? threadKey.slice("private:".length) : null;
}

function getThreadPath(threadKey: ChatThreadKey): `/${string}` {
  const playerId = getPrivateThreadPlayerId(threadKey);

  return playerId === null ? `/chat/${threadKey}` : `/chat/private/${encodeURIComponent(playerId)}`;
}

export function createChatApi(client: ApiClient) {
  function createSignal(signal: AbortSignal): AbortSignal {
    return AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS)]);
  }

  return {
    /** The newest messages, or the ones that are older than `before`. */
    async getHistory(
      threadKey: ChatThreadKey,
      { before, limit, signal }: { before?: string; limit: number; signal: AbortSignal },
    ): Promise<ChatHistoryPage> {
      const response = await client.get<Unverified<ChatHistoryPage>>(getThreadPath(threadKey), {
        query: { before, limit },
        signal: createSignal(signal),
      });

      return {
        messages: readList(response?.messages, isChatMessage).reverse(),
        nextBefore: typeof response?.nextBefore === "string" ? response.nextBefore : null,
      };
    },

    async getOwnPlayer(signal: AbortSignal): Promise<OwnPlayer> {
      const player = await client.get<Unverified<OwnPlayer>>("/players/me", { signal: createSignal(signal) });

      if (typeof player?.id !== "string") {
        throw new Error("The API answered without the player");
      }

      return { club: isClub(player.club) ? player.club : null, id: player.id };
    },

    /** From the one with the newest message to the oldest one. */
    async getPrivateConversations(signal: AbortSignal): Promise<PrivateConversation[]> {
      const response = await client.get<Unverified<{ conversations: PrivateConversation[] }>>(
        "/chat/private/conversations",
        { signal: createSignal(signal) },
      );

      return readList(response?.conversations, isPrivateConversation);
    },

    /** Marks everything that the player sent. */
    async markConversationAsRead(playerId: string, signal: AbortSignal): Promise<void> {
      await client.post(`/chat/private/${encodeURIComponent(playerId)}/read`, { signal: createSignal(signal) });
    },

    /** Returns `null` when the message was sent but the answer cannot be read. */
    async sendMessage(threadKey: ChatThreadKey, body: string, signal: AbortSignal): Promise<ChatMessage | null> {
      const response = await client.post<Unverified<{ message: ChatMessage }>>(getThreadPath(threadKey), {
        body: { body },
        signal: createSignal(signal),
      });

      return isChatMessage(response?.message) ? response.message : null;
    },
  };
}

export type ChatApi = ReturnType<typeof createChatApi>;
