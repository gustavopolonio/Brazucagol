export type ShareClaimErrorCode =
  | "player_not_found"
  | "share_claim_not_found"
  | "share_claim_already_pending"
  | "share_claim_already_approved"
  | "instagram_handle_in_use"
  | "share_claim_not_pending"
  | "share_claim_player_deleted"
  | "share_reward_item_missing";

const REFUSALS: Record<ShareClaimErrorCode, { statusCode: number; message: string }> = {
  player_not_found: { statusCode: 404, message: "Player not found." },
  share_claim_not_found: { statusCode: 404, message: "Share claim not found." },
  share_claim_already_pending: {
    statusCode: 409,
    message: "The player already has a claim waiting for the review.",
  },
  share_claim_already_approved: {
    statusCode: 409,
    message: "The player already received the reward.",
  },
  instagram_handle_in_use: {
    statusCode: 409,
    message: "This Instagram account is already in the claim of another player.",
  },
  share_claim_not_pending: { statusCode: 409, message: "The claim was already reviewed." },
  share_claim_player_deleted: {
    statusCode: 409,
    message: "The player was deleted, so the claim can only be rejected.",
  },
  share_reward_item_missing: {
    statusCode: 409,
    message: "The store has no VIP item for the reward. Nothing was changed.",
  },
};

// An expected refusal. The routes send its code and its message to the client.
export class ShareClaimError extends Error {
  readonly code: ShareClaimErrorCode;
  readonly statusCode: number;

  constructor(code: ShareClaimErrorCode) {
    super(REFUSALS[code].message);
    this.name = "ShareClaimError";
    this.code = code;
    this.statusCode = REFUSALS[code].statusCode;
  }
}
