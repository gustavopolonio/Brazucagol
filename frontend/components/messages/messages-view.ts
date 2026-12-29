import type { MessageItem, MessageThread } from "@/components/messages/messages-data";
import type { ChatMessage, ChatPlayer, OwnPlayer, PrivateConversation } from "@/lib/chat-api";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";
import { MAX_CHAT_MESSAGE_LENGTH } from "../../lib/chat-api.ts";
import { getImageUrl } from "../../lib/image-url.ts";
import { getServerListFailure } from "../../lib/server-list.ts";
import { formatLastMessageDate, formatLocalDateTime, formatLocalTime, getLocalDateValue } from "./message-dates.ts";

export type MessageLink = {
  href: string;
  label: string;
};

export type MessageItemView = MessageItem & {
  /** Only in the real data: with it, the name of the author opens a private chat. */
  author?: ChatPlayer;
  /** Only in the messages that the player sent in a private chat. */
  isRead?: boolean;
  /** Only in the notifications. */
  isUnread?: boolean;
  /** Only in the notifications: the screen that shows more about it. */
  link?: MessageLink | null;
};

export type MessageThreadView = MessageThread & {
  imageUrl?: string;
};

export type SendFailure = {
  message: string;
  /** The message is no longer true after this time. `null` when it does not expire. */
  retryAfterMilliseconds: number | null;
};

const DELETED_PLAYER_NAME = "Jogador aposentado";

export const GLOBAL_CHAT_THREAD: MessageThreadView = {
  accentColor: "#0ea5e9",
  avatarLabel: "G",
  category: "global",
  id: "global",
  lastMessageAt: "",
  messages: [],
  subtitle: "Chat geral dos jogadores",
  title: "Arquibancada",
};

function getPlayerName({ isDeleted, name }: ChatPlayer): string {
  return isDeleted ? DELETED_PLAYER_NAME : name;
}

/** The first letter, also when it is an emoji. */
function getInitial(name: string): string {
  return (Array.from(name.trim())[0] ?? "?").toUpperCase();
}

export function getClubChatThread(ownPlayer: OwnPlayer | null): MessageThreadView {
  const club = ownPlayer?.club ?? null;

  return {
    accentColor: "#15803d",
    avatarLabel: getInitial(club?.name ?? "Clube"),
    category: "club",
    id: "club",
    imageUrl: getImageUrl(club?.logoUrl ?? null),
    lastMessageAt: "",
    messages: [],
    subtitle: "Chat do clube",
    title: club ? `Vestiário do ${club.name}` : "Vestiário",
  };
}

/** The header of a private chat. */
export function getPrivateChatThread(player: ChatPlayer): MessageThreadView {
  const playerName = getPlayerName(player);

  return {
    accentColor: "#16a34a",
    avatarLabel: getInitial(playerName),
    category: "private",
    id: player.id,
    imageUrl: getImageUrl(player.club?.logoUrl ?? null),
    lastMessageAt: "",
    messages: [],
    subtitle: player.isDeleted ? "Não recebe mais mensagens" : (player.club?.name ?? "Sem clube"),
    title: playerName,
  };
}

/** The items of the list of conversations. */
export function toConversationThreads(conversations: PrivateConversation[], now: Date): MessageThreadView[] {
  return conversations.map(({ lastMessage, player, unreadCount }) => ({
    ...getPrivateChatThread(player),
    lastMessageAt: formatLastMessageDate(new Date(lastMessage.createdAt), now),
    subtitle: lastMessage.senderPlayerId === player.id ? lastMessage.body : `Você: ${lastMessage.body}`,
    unreadCount,
  }));
}

export function toMessageItems(messages: ChatMessage[], ownPlayerId: string | null): MessageItemView[] {
  return messages.map((message) => {
    const createdAt = new Date(message.createdAt);
    const isOwn = message.sender.id === ownPlayerId;

    return {
      author: message.sender,
      authorName: getPlayerName(message.sender),
      body: message.body,
      id: message.id,
      isOwn,
      isRead: isOwn && message.scope === "private" ? message.readAt !== null : undefined,
      sentAt: formatLocalTime(createdAt),
      sentAtDate: getLocalDateValue(createdAt),
    };
  });
}

/** Two players can have the same name, for example the deleted ones. */
export function isSameAuthor(firstMessage: MessageItemView, secondMessage: MessageItemView): boolean {
  return (firstMessage.author?.id ?? firstMessage.authorName) === (secondMessage.author?.id ?? secondMessage.authorName);
}

function getErrorDetail(error: ApiError, detailName: "mutedUntil" | "retryAfterMs"): unknown {
  return (error.responseBody as Partial<Record<string, unknown>> | null | undefined)?.[detailName];
}

/** Why there are no messages on the screen. Never shows the text of the server, which is in English. */
export function getChatFailureMessage(error: unknown): string {
  switch (error instanceof ApiError ? error.serverMessage : null) {
  case "not_in_club":
    return "Você não está em nenhum clube. Entre em um clube para conversar no vestiário.";

  case "recipient_not_found":
    return "Este jogador não existe mais.";

  default:
    return getServerListFailure(error, "Não foi possível carregar as mensagens.").message;
  }
}

/** Why the message was not sent. */
export function getSendFailure(error: unknown): SendFailure {
  const createFailure = (message: string): SendFailure => ({ message, retryAfterMilliseconds: null });

  // For example, the time limit of the request.
  if (!(error instanceof ApiError) || error.status === NO_RESPONSE_STATUS) {
    return createFailure("O servidor não respondeu, e a mensagem pode não ter sido enviada.");
  }

  switch (error.serverMessage) {
  case "rate_limited": {
    const retryAfterMilliseconds = Number(getErrorDetail(error, "retryAfterMs"));

    if (!(retryAfterMilliseconds > 0)) {
      return createFailure("Você está enviando mensagens rápido demais. Aguarde um pouco.");
    }

    const seconds = Math.ceil(retryAfterMilliseconds / 1000);

    return {
      message: `Você está enviando mensagens rápido demais. Aguarde ${seconds} ${seconds === 1 ? "segundo" : "segundos"}.`,
      retryAfterMilliseconds,
    };
  }

  case "muted": {
    const mutedUntil = new Date(String(getErrorDetail(error, "mutedUntil")));

    return createFailure(
      Number.isNaN(mutedUntil.getTime())
        ? "Você está silenciado e não pode enviar mensagens."
        : `Você está silenciado e não pode enviar mensagens até ${formatLocalDateTime(mutedUntil)}.`,
    );
  }

  case "not_in_club":
  case "recipient_not_found":
    return createFailure(getChatFailureMessage(error));
  }

  switch (error.status) {
  case 400:
    return createFailure(`Esta mensagem não é aceita. Escreva um texto de até ${MAX_CHAT_MESSAGE_LENGTH} caracteres.`);

  case 401:
    return createFailure("Sua sessão terminou. Entre novamente.");

  default:
    return createFailure("Não foi possível enviar a mensagem.");
  }
}
