import { apiClient, type createApiClient } from "./api-client.ts";
import { isDateText, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

const SHARE_CLAIM_STATUSES = ["approved", "pending", "rejected"] as const;

export type ShareClaimStatus = (typeof SHARE_CLAIM_STATUSES)[number];

/** A Story that the player says to have posted, and what an admin decided about it. */
export type ShareClaim = {
  createdAt: string;
  id: string;
  /** Without "@". */
  instagramHandle: string;
  /** Written by the admin. `null` when the claim was not rejected. */
  rejectReason: string | null;
  /** `null` while no admin decided. */
  reviewedAt: string | null;
  status: ShareClaimStatus;
};

export function isShareClaim(value: unknown): value is ShareClaim {
  const claim = value as Unverified<ShareClaim>;

  return (
    typeof claim?.id === "string" &&
    typeof claim.instagramHandle === "string" &&
    SHARE_CLAIM_STATUSES.some((status) => status === claim.status) &&
    (claim.rejectReason === null || typeof claim.rejectReason === "string") &&
    isDateText(claim.createdAt) &&
    (claim.reviewedAt === null || isDateText(claim.reviewedAt))
  );
}

export function createShareClaimsApi(client: ApiClient) {
  return {
    /** The claim that is pending or approved, or else the last one that was rejected. `null` without any. */
    async getShareClaim(signal?: AbortSignal): Promise<ShareClaim | null> {
      const response = await client.get<Unverified<{ claim: ShareClaim }>>("/players/me/share-claims", { signal });

      if (response?.claim !== null && !isShareClaim(response?.claim)) {
        throw new Error("The API answered with a share claim that cannot be read");
      }

      return response.claim;
    },

    async sendShareClaim(instagramHandle: string): Promise<void> {
      await client.post("/players/me/share-claims", { body: { instagramHandle } });
    },
  };
}

export type ShareClaimsApi = ReturnType<typeof createShareClaimsApi>;

export const shareClaimsApi = createShareClaimsApi(apiClient);
