"use client";

import { demoPlayerProfileData } from "@/components/profile/profileDemoData";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { usePlayerProfile } from "@/components/session/usePlayerProfile";
import { useServerAction } from "@/components/session/useServerAction";
import { accountApi } from "@/lib/account-api";
import { logOut } from "@/lib/log-out";
import { getServerListFailure, type ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import type { ActionFeedback } from "@/lib/transfer-messages";

const LOGIN_PATH = "/entrar";

type DeleteAccount = {
  /** Then the app opens the login page. With mock data nothing is deleted and only `onSimulated` is called. */
  deleteAccount: (onSimulated: () => void) => void;
  /** Why the account was not deleted, or `null`. */
  failureMessage: string | null;
  /** Also true after the account was deleted, until the browser leaves this page. */
  isDeleting: boolean;
  /** One item: what the player has to type. */
  nicknameList: ServerList<string>;
  reloadNickname: () => void;
};

function useServerDeleteAccount(): DeleteAccount {
  const { reloadSession } = usePlayerSession();
  const { list, reload } = usePlayerProfile(({ name }) => name);
  const { feedback, run, runningActionId } = useServerAction(async () => {});

  async function deleteAccount(): Promise<ActionFeedback> {
    try {
      await accountApi.deleteAccount();
    } catch (error) {
      const { isSessionRefused, message } = getServerListFailure(error, "Não foi possível excluir a conta.");

      if (isSessionRefused) {
        // Also when the account was deleted but the answer did not arrive: `SessionGuard` asks for the login.
        reloadSession();
      }

      return { text: message, tone: "error" };
    }

    // The session already ended in the server. This takes its cookie out of the browser.
    await logOut();
    // A new page, so that nothing of the deleted player stays in the memory of the app.
    window.location.replace(LOGIN_PATH);

    return { text: "Conta excluída.", tone: "success" };
  }

  return {
    deleteAccount: () => run("deleteAccount", deleteAccount),
    failureMessage: feedback?.tone === "error" ? feedback.text : null,
    isDeleting: runningActionId !== null || feedback?.tone === "success",
    nicknameList: list,
    reloadNickname: reload,
  };
}

const MOCK_DELETE_ACCOUNT: DeleteAccount = {
  deleteAccount: (onSimulated) => onSimulated(),
  failureMessage: null,
  isDeleting: false,
  nicknameList: { items: [demoPlayerProfileData.playerName], status: "ready" },
  reloadNickname: () => {},
};

export const useDeleteAccount = SERVER_URL ? useServerDeleteAccount : () => MOCK_DELETE_ACCOUNT;
