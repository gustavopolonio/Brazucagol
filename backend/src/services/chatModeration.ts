import { db } from "@/lib/drizzle";
import {
  listClubChatMessagesForAdmin,
  listGlobalChatMessagesForAdmin,
  softDeleteClubChatMessage,
  softDeleteGlobalChatMessage,
  type AdminChatMessageRow,
} from "@/repositories/chatRepository";
import {
  countActiveChatMutes,
  listActiveChatMutes,
  updatePlayerChatMute,
} from "@/repositories/playerRepository";
import { toChatPlayer, toHistoryPage, type ChatHistoryPage } from "@/services/chat";
import { ChatError } from "@/services/chatError";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

function toAdminChatMessage({ deletedAt, sender, ...message }: AdminChatMessageRow) {
  return { ...message, isDeleted: deletedAt !== null, sender: toChatPlayer(sender) };
}

interface GetGlobalChatMessagesForAdminParams extends ChatHistoryPage {
  search: string | undefined;
}

export async function getGlobalChatMessagesForAdmin(params: GetGlobalChatMessagesForAdminParams) {
  const rows = await listGlobalChatMessagesForAdmin({ db, ...params });
  const messages = rows.map((row) => ({
    ...toAdminChatMessage(row),
    scope: "global" as const,
    club: null,
  }));

  return toHistoryPage(messages, params.limit);
}

interface GetClubChatMessagesForAdminParams extends GetGlobalChatMessagesForAdminParams {
  clubId: string | undefined;
}

export async function getClubChatMessagesForAdmin(params: GetClubChatMessagesForAdminParams) {
  const rows = await listClubChatMessagesForAdmin({ db, ...params });
  const messages = rows.map(({ club, ...row }) => ({
    ...toAdminChatMessage(row),
    scope: "club" as const,
    club,
  }));

  return toHistoryPage(messages, params.limit);
}

interface DeleteChatMessageParams {
  scope: "global" | "club";
  messageId: string;
  adminUserId: string;
}

export async function deleteChatMessage({
  scope,
  messageId,
  adminUserId,
}: DeleteChatMessageParams): Promise<void> {
  const softDeleteMessage =
    scope === "global" ? softDeleteGlobalChatMessage : softDeleteClubChatMessage;
  const isDeleted = await softDeleteMessage({ db, messageId, deletedBy: adminUserId });

  if (!isDeleted) {
    throw new ChatError("message_not_found");
  }
}

interface SetPlayerChatMuteParams {
  playerId: string;
  // Null takes the mute away
  chatMutedUntil: Date | null;
  chatMuteReason: string | null;
  adminUserId: string;
}

export async function setPlayerChatMute({
  playerId,
  chatMutedUntil,
  chatMuteReason,
  adminUserId,
}: SetPlayerChatMuteParams) {
  const mutedPlayer = await updatePlayerChatMute({
    db,
    playerId,
    chatMutedUntil,
    chatMuteReason,
    chatMutedBy: chatMutedUntil ? adminUserId : null,
  });

  if (!mutedPlayer) {
    throw new ChatError("player_not_found");
  }

  return {
    playerId: mutedPlayer.id,
    chatMutedUntil: mutedPlayer.chatMutedUntil,
    chatMuteReason: mutedPlayer.chatMuteReason,
  };
}

export async function getActiveChatMutesPage({ page, limit }: Pagination) {
  const currentDate = new Date();
  const [mutes, total] = await Promise.all([
    listActiveChatMutes({ db, currentDate, limit, offset: getPaginationOffset({ page, limit }) }),
    countActiveChatMutes({ db, currentDate }),
  ]);

  return { mutes, page, limit, total };
}
