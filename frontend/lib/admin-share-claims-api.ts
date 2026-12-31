import { getFirstEntries } from "./admin-list-api.ts";
import { apiClient, type createApiClient } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";
import type { ListStart } from "./growing-list.ts";
import { isShareClaim, type ShareClaim } from "./share-claims-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

/** The same limit as the reason in `backend/src/routes/adminShareClaims.ts`. */
export const MAX_REJECT_REASON_LENGTH = 300;

export type AdminShareClaim = ShareClaim & {
  player: {
    id: string;
    /** A deleted player cannot receive the reward, so the claim can only be rejected. */
    isDeleted: boolean;
    name: string;
  };
};

function isAdminShareClaim(value: unknown): value is AdminShareClaim {
  const player = (value as Unverified<AdminShareClaim>)?.player as Unverified<AdminShareClaim["player"]>;

  return (
    isShareClaim(value) &&
    typeof player?.id === "string" &&
    typeof player.isDeleted === "boolean" &&
    typeof player.name === "string"
  );
}

/** Only for an admin: the API answers 403 to anyone else. */
export function createAdminShareClaimsApi(client: ApiClient) {
  return {
    /** Gives the reward. It is safe to repeat: `isRepeated` says that the player already had it. */
    async approveShareClaim(shareClaimId: string): Promise<{ isRepeated: boolean }> {
      const response = await client.post<Unverified<{ isRepeated: boolean }>>(
        `/admin/share-claims/${encodeURIComponent(shareClaimId)}/approve`,
      );

      return { isRepeated: response?.isRepeated === true };
    },

    /** The first `count` claims that wait for an admin, from the oldest one. */
    getPendingShareClaims(count: number, signal?: AbortSignal): Promise<ListStart<AdminShareClaim>> {
      return getFirstEntries(client, "/admin/share-claims", "claims", isAdminShareClaim, count, {
        signal,
        status: "pending",
      });
    },

    /** The player reads the reason. */
    async rejectShareClaim(shareClaimId: string, reason: string): Promise<void> {
      await client.post(`/admin/share-claims/${encodeURIComponent(shareClaimId)}/reject`, { body: { reason } });
    },
  };
}

export type AdminShareClaimsApi = ReturnType<typeof createAdminShareClaimsApi>;

export const adminShareClaimsApi = createAdminShareClaimsApi(apiClient);
