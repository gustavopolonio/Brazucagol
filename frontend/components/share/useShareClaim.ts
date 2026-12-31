"use client";

import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { mockShareClaimsApi } from "@/components/share/share-data";
import { toInstagramHandle } from "@/lib/instagram";
import { SERVER_URL } from "@/lib/server-url";
import { getShareClaimErrorFeedback } from "@/lib/share-claim-messages";
import { shareClaimsApi as serverShareClaimsApi, type ShareClaimsApi } from "@/lib/share-claims-api";

const shareClaimsApi: ShareClaimsApi = SERVER_URL ? serverShareClaimsApi : mockShareClaimsApi;

/** The claim of the player, which is loaded again after each one that is sent. */
export function useShareClaim() {
  const { content, refresh, reload } = useServerData(
    shareClaimsApi.getShareClaim,
    "Não foi possível carregar o seu compartilhamento.",
  );
  const { feedback, run, runningActionId } = useServerAction(refresh);

  return {
    content,
    feedback,
    isSending: runningActionId !== null,
    reload,
    send: (typedHandle: string): void =>
      run("sendShareClaim", async () => {
        try {
          await shareClaimsApi.sendShareClaim(toInstagramHandle(typedHandle));

          return { text: "Enviado! O VIP chega ao seu inventário depois da conferência.", tone: "success" };
        } catch (error) {
          return getShareClaimErrorFeedback(error);
        }
      }),
  };
}
