import { z } from "zod";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import { db } from "@/lib/drizzle";
import {
  getChatPlayerById,
  insertClubChatMessage,
  insertGlobalChatMessage,
  insertPrivateChatMessage,
  listClubChatMessages,
  listGlobalChatMessages,
  listPrivateChatMessages,
  listPrivateConversations,
  markPrivateChatMessagesAsRead,
  type ChatPlayerRow,
} from "@/repositories/chatRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { ChatError } from "@/services/chatError";
import { consumeChatRateLimit } from "@/services/chatRateLimit";
import { buildClubChatRoomName, GLOBAL_CHAT_ROOM_NAME } from "@/sockets/chatRooms";
import { emitToRooms } from "@/sockets/emitter";
import {
  type ChatMessagePayload,
  type ChatPlayer,
  type ClubChatMessagePayload,
  type GlobalChatMessagePayload,
  type PrivateChatMessagePayload,
} from "@/types/chat.types";

const MAX_CHAT_MESSAGE_LENGTH = 500;
const MAX_PRIVATE_CONVERSATIONS = 100;

// Line breaks are the only control character allowed: the message composer is multiline.
const FORBIDDEN_CONTROL_CHARACTER_PATTERN = new RegExp("[^\\P{Cc}\\n]", "u");
// Neither a space nor an invisible character, such as a zero-width space.
const VISIBLE_CHARACTER_PATTERN = new RegExp("[^\\s\\p{C}]", "u");

export const chatMessageBodySchema = z
  .string()
  .transform((body) => body.replace(/\r\n/g, "\n").trim())
  .pipe(
    z
      .string()
      .max(MAX_CHAT_MESSAGE_LENGTH)
      .refine((body) => VISIBLE_CHARACTER_PATTERN.test(body), {
        message: "Message must not be empty",
      })
      .refine((body) => !FORBIDDEN_CONTROL_CHARACTER_PATTERN.test(body), {
        message: "Message must not contain control characters",
      })
  );

export const sendChatMessageSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.literal("global"), body: chatMessageBodySchema }),
  z.object({ scope: z.literal("club"), body: chatMessageBodySchema }),
  z.object({ scope: z.literal("private"), body: chatMessageBodySchema, toPlayerId: z.uuid() }),
]);

export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>;

export interface ChatHistoryPage {
  beforeMessageId: string | undefined;
  limit: number;
}

export function toChatPlayer(player: ChatPlayerRow): ChatPlayer {
  if (player.deletedAt) {
    return { id: player.id, name: DELETED_PLAYER_NAME, level: null, club: null, isDeleted: true };
  }

  return {
    id: player.id,
    name: player.name,
    level: player.level,
    club: player.clubName ? { name: player.clubName, logoUrl: player.clubLogoUrl } : null,
    isDeleted: false,
  };
}

// `nextBefore` is the `before` of the next (older) page. It is null when this page is not full, so the
// last page can be an empty one.
export function toHistoryPage<Message extends { id: string }>(messages: Message[], limit: number) {
  return {
    messages,
    nextBefore: messages.length === limit ? messages[messages.length - 1].id : null,
  };
}

async function getLoggedPlayerId(userId: string): Promise<string> {
  const player = await getPlayerIdByUserId({ db, userId });

  if (!player) {
    throw new ChatError("player_not_found");
  }

  return player.id;
}

async function assertChatRateLimit(
  playerId: string,
  scope: SendChatMessageInput["scope"]
): Promise<void> {
  const { retryAfterMs } = await consumeChatRateLimit({ playerId, scope });

  if (retryAfterMs > 0) {
    throw new ChatError("rate_limited", { retryAfterMs });
  }
}

async function sendGlobalChatMessage(
  sender: ChatPlayerRow,
  body: string
): Promise<GlobalChatMessagePayload> {
  await assertChatRateLimit(sender.id, "global");

  const insertedMessage = await insertGlobalChatMessage({ db, senderPlayerId: sender.id, body });
  const message: GlobalChatMessagePayload = {
    ...insertedMessage,
    scope: "global",
    sender: toChatPlayer(sender),
  };

  emitToRooms([GLOBAL_CHAT_ROOM_NAME], "chat:global:message", message);

  return message;
}

async function sendClubChatMessage(
  sender: ChatPlayerRow,
  body: string
): Promise<ClubChatMessagePayload> {
  const { clubId } = sender;

  if (!clubId) {
    throw new ChatError("not_in_club");
  }

  await assertChatRateLimit(sender.id, "club");

  const insertedMessage = await insertClubChatMessage({ db, clubId, playerId: sender.id, body });
  const message: ClubChatMessagePayload = {
    ...insertedMessage,
    scope: "club",
    clubId,
    sender: toChatPlayer(sender),
  };

  emitToRooms([buildClubChatRoomName(clubId)], "chat:club:message", message);

  return message;
}

async function sendPrivateChatMessage(
  sender: ChatPlayerRow,
  recipientPlayerId: string,
  body: string
): Promise<PrivateChatMessagePayload> {
  if (recipientPlayerId === sender.id) {
    throw new ChatError("cannot_message_self");
  }

  const recipient = await getChatPlayerById({ db, playerId: recipientPlayerId });

  if (!recipient || recipient.deletedAt) {
    throw new ChatError("recipient_not_found");
  }

  await assertChatRateLimit(sender.id, "private");

  const insertedMessage = await insertPrivateChatMessage({
    db,
    senderPlayerId: sender.id,
    recipientPlayerId,
    body,
  });
  const message: PrivateChatMessagePayload = {
    ...insertedMessage,
    scope: "private",
    recipientPlayerId,
    readAt: null,
    sender: toChatPlayer(sender),
  };

  // The sender receives it too, like in the other scopes, so their other tabs stay up to date.
  emitToRooms(
    [`player:${recipientPlayerId}`, `player:${sender.id}`],
    "chat:private:message",
    message
  );

  return message;
}

interface SendChatMessageParams {
  playerId: string;
  input: SendChatMessageInput;
}

// Used by both the socket event and the HTTP routes.
export async function sendChatMessage({
  playerId,
  input,
}: SendChatMessageParams): Promise<ChatMessagePayload> {
  const sender = await getChatPlayerById({ db, playerId });

  if (!sender || sender.deletedAt) {
    throw new ChatError("player_not_found");
  }

  if (sender.chatMutedUntil && sender.chatMutedUntil.getTime() > Date.now()) {
    throw new ChatError("muted", { mutedUntil: sender.chatMutedUntil });
  }

  switch (input.scope) {
    case "global":
      return sendGlobalChatMessage(sender, input.body);
    case "club":
      return sendClubChatMessage(sender, input.body);
    case "private":
      return sendPrivateChatMessage(sender, input.toPlayerId, input.body);
  }
}

interface SendLoggedPlayerChatMessageParams {
  userId: string;
  input: SendChatMessageInput;
}

export async function sendLoggedPlayerChatMessage({
  userId,
  input,
}: SendLoggedPlayerChatMessageParams): Promise<ChatMessagePayload> {
  return sendChatMessage({ playerId: await getLoggedPlayerId(userId), input });
}

interface GetLoggedPlayerChatHistoryParams extends ChatHistoryPage {
  userId: string;
}

export async function getGlobalChatHistory({
  userId,
  beforeMessageId,
  limit,
}: GetLoggedPlayerChatHistoryParams) {
  await getLoggedPlayerId(userId);

  const rows = await listGlobalChatMessages({ db, beforeMessageId, limit });
  const messages = rows.map(
    (row): GlobalChatMessagePayload => ({
      ...row,
      scope: "global",
      sender: toChatPlayer(row.sender),
    })
  );

  return toHistoryPage(messages, limit);
}

export async function getClubChatHistory({
  userId,
  beforeMessageId,
  limit,
}: GetLoggedPlayerChatHistoryParams) {
  const playerId = await getLoggedPlayerId(userId);
  const player = await getChatPlayerById({ db, playerId });
  const clubId = player?.clubId;

  if (!clubId) {
    throw new ChatError("not_in_club");
  }

  const rows = await listClubChatMessages({ db, clubId, beforeMessageId, limit });
  const messages = rows.map(
    (row): ClubChatMessagePayload => ({
      ...row,
      scope: "club",
      clubId,
      sender: toChatPlayer(row.sender),
    })
  );

  return toHistoryPage(messages, limit);
}

interface GetPrivateChatHistoryParams extends GetLoggedPlayerChatHistoryParams {
  otherPlayerId: string;
}

export async function getPrivateChatHistory({
  userId,
  otherPlayerId,
  beforeMessageId,
  limit,
}: GetPrivateChatHistoryParams) {
  const playerId = await getLoggedPlayerId(userId);
  const otherPlayer = await getChatPlayerById({ db, playerId: otherPlayerId });

  if (!otherPlayer) {
    throw new ChatError("recipient_not_found");
  }

  const rows = await listPrivateChatMessages({
    db,
    playerId,
    otherPlayerId,
    beforeMessageId,
    limit,
  });
  const messages = rows.map(
    (row): PrivateChatMessagePayload => ({
      ...row,
      scope: "private",
      sender: toChatPlayer(row.sender),
    })
  );

  return { player: toChatPlayer(otherPlayer), ...toHistoryPage(messages, limit) };
}

export async function getPrivateConversations(userId: string) {
  const playerId = await getLoggedPlayerId(userId);
  const rows = await listPrivateConversations({ db, playerId, limit: MAX_PRIVATE_CONVERSATIONS });

  return {
    conversations: rows.map((row) => ({ ...row, player: toChatPlayer(row.player) })),
  };
}

interface MarkPrivateConversationAsReadParams {
  userId: string;
  otherPlayerId: string;
}

export async function markPrivateConversationAsRead({
  userId,
  otherPlayerId,
}: MarkPrivateConversationAsReadParams) {
  const markedCount = await markPrivateChatMessagesAsRead({
    db,
    recipientPlayerId: await getLoggedPlayerId(userId),
    senderPlayerId: otherPlayerId,
    readAt: new Date(),
  });

  return { markedCount };
}
