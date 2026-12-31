"use client";

import { mockAdminShareClaimsApi } from "@/components/admin/share-claims/admin-share-claims-data";
import { getApprovedText, getRejectedText } from "@/components/admin/share-claims/admin-share-claims-view";
import { useAdminList } from "@/components/admin/useAdminList";
import { useServerAction } from "@/components/session/useServerAction";
import { getAdminShareClaimErrorFeedback } from "@/lib/admin-share-claim-messages";
import { adminShareClaimsApi, type AdminShareClaim, type AdminShareClaimsApi } from "@/lib/admin-share-claims-api";
import { SERVER_URL } from "@/lib/server-url";

const shareClaimsApi: AdminShareClaimsApi = SERVER_URL ? adminShareClaimsApi : mockAdminShareClaimsApi;

/** Runs one action at a time. It only ends when the list was loaded again, which also notices a session that ended. */
export function useAdminShareClaims() {
  const listState = useAdminList<AdminShareClaim>(
    shareClaimsApi.getPendingShareClaims,
    "Não foi possível carregar os compartilhamentos.",
  );
  const { feedback, run, runningActionId } = useServerAction(listState.refresh);

  return {
    approveShareClaim: (claim: AdminShareClaim): void =>
      run(`approveShareClaim:${claim.id}`, async () => {
        try {
          const { isRepeated } = await shareClaimsApi.approveShareClaim(claim.id);

          return { text: getApprovedText(claim, isRepeated), tone: "success" };
        } catch (error) {
          return getAdminShareClaimErrorFeedback("approveShareClaim", error);
        }
      }),
    feedback,
    isBusy: runningActionId !== null,
    listState,
    rejectShareClaim: (claim: AdminShareClaim, reason: string): void =>
      run(`rejectShareClaim:${claim.id}`, async () => {
        try {
          await shareClaimsApi.rejectShareClaim(claim.id, reason);

          return { text: getRejectedText(claim), tone: "success" };
        } catch (error) {
          return getAdminShareClaimErrorFeedback("rejectShareClaim", error);
        }
      }),
  };
}
