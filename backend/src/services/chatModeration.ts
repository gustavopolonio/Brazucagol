import { db } from "@/lib/drizzle";
import {
  softDeleteClubChatMessage,
  softDeleteGlobalChatMessage,
} from "@/repositories/chatRepository";
import { updatePlayerChatMutedUntil } from "@/repositories/playerRepository";
import { ChatError } from "@/services/chatError";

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
  chatMutedUntil: Date | null;
}

export async function setPlayerChatMute({ playerId, chatMutedUntil }: SetPlayerChatMuteParams) {
  const mutedPlayer = await updatePlayerChatMutedUntil({ db, playerId, chatMutedUntil });

  if (!mutedPlayer) {
    throw new ChatError("player_not_found");
  }

  return { playerId: mutedPlayer.id, chatMutedUntil: mutedPlayer.chatMutedUntil };
}
