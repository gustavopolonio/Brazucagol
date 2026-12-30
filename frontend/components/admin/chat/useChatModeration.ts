"use client";

import { mockAdminChatApi } from "@/components/admin/chat/admin-chat-data";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { useServerAction } from "@/components/session/useServerAction";
import { adminChatApi, type AdminChatApi } from "@/lib/admin-chat-api";
import { getAdminErrorFeedback, type AdminAction } from "@/lib/admin-messages";
import { SERVER_URL } from "@/lib/server-url";
import { isSessionRefusal } from "@/lib/session-refusal";

export const chatModerationApi: AdminChatApi = SERVER_URL ? adminChatApi : mockAdminChatApi;

export type ModerationRequest = {
  /** Returns what to say when the server confirmed. */
  action: () => Promise<string>;
  actionId: string;
  adminAction: AdminAction;
  /** Runs after an error too, because the list on the screen may be old. */
  refresh: () => Promise<void>;
};

/** The list is loaded again by each request, and not by this hook. */
async function refreshNothing(): Promise<void> {}

/** Runs one action at a time. It only ends when the list was loaded again. */
export function useModerationActions() {
  const { reloadSession } = usePlayerSession();
  const { feedback, run, runningActionId } = useServerAction(refreshNothing);

  return {
    feedback,
    isBusy: runningActionId !== null,
    runAction: ({ action, actionId, adminAction, refresh }: ModerationRequest): void =>
      run(actionId, async () => {
        try {
          return { text: await action(), tone: "success" };
        } catch (error) {
          // `AdminGuard` asks for the login, or hides the screen, only if the session really changed.
          if (isSessionRefusal(error)) {
            reloadSession();
          }

          return getAdminErrorFeedback(adminAction, error);
        } finally {
          await refresh();
        }
      }),
    runningActionId,
  };
}
