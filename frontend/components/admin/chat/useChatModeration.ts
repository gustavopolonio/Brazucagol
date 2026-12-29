"use client";

import { getMutedText, getUnmutedText, type ModeratedPlayer } from "@/components/admin/chat/admin-chat-view";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { useServerAction } from "@/components/session/useServerAction";
import { adminChatApi, type ModeratedChatScope } from "@/lib/admin-chat-api";
import { getAdminErrorFeedback, type AdminAction } from "@/lib/admin-messages";
import { SERVER_URL } from "@/lib/server-url";
import { isSessionRefusal } from "@/lib/session-refusal";
import type { ActionFeedback } from "@/lib/transfer-messages";

export type ChatModerationActionId = "delete-message" | "mute" | "unmute";

type ChatModeration = {
  deleteMessage: (scope: ModeratedChatScope, messageId: string, onDeleted: () => void) => void;
  feedback: ActionFeedback | null;
  mutePlayer: (player: ModeratedPlayer, durationMilliseconds: number) => void;
  runningActionId: string | null;
  unmutePlayer: (player: ModeratedPlayer) => void;
};

/** This panel has no data to load again after an action. */
async function refreshNothing(): Promise<void> {}

function useServerChatModeration(): ChatModeration {
  const { reloadSession } = usePlayerSession();
  const { feedback, run, runningActionId } = useServerAction(refreshNothing);

  function runAction(
    actionId: ChatModerationActionId,
    adminAction: AdminAction,
    action: () => Promise<string>,
  ): void {
    run(actionId, () =>
      action().then(
        (text) => ({ text, tone: "success" }),
        (error: unknown) => {
          // `AdminGuard` asks for the login, or hides the screen, only if the session really changed.
          if (isSessionRefusal(error)) {
            reloadSession();
          }

          return getAdminErrorFeedback(adminAction, error);
        },
      ),
    );
  }

  return {
    deleteMessage: (scope, messageId, onDeleted) =>
      runAction("delete-message", "deleteMessage", async () => {
        await adminChatApi.deleteMessage(scope, messageId);
        onDeleted();

        return "Mensagem apagada.";
      }),
    feedback,
    mutePlayer: (player, durationMilliseconds) =>
      runAction("mute", "mute", async () =>
        getMutedText(player, await adminChatApi.setChatMute(player.id, new Date(Date.now() + durationMilliseconds))),
      ),
    runningActionId,
    unmutePlayer: (player) =>
      runAction("unmute", "unmute", async () => {
        await adminChatApi.setChatMute(player.id, null);

        return getUnmutedText(player);
      }),
  };
}

const MOCK_CHAT_MODERATION: ChatModeration = {
  deleteMessage: () => {},
  feedback: null,
  mutePlayer: () => {},
  runningActionId: null,
  unmutePlayer: () => {},
};

export const useChatModeration: () => ChatModeration = SERVER_URL
  ? useServerChatModeration
  : () => MOCK_CHAT_MODERATION;
