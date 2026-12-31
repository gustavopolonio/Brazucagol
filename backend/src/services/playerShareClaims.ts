import {
  SHARE_REWARD_VIP_DURATION_SECONDS,
  SHARE_REWARD_VIP_QUANTITY,
} from "@/config/shareRewards";
import { type ShareClaimStatus } from "@/db/schema";
import { db } from "@/lib/drizzle";
import {
  getPlayerIdByUserId,
  getPlayerIdByUserIdForUpdate,
  getPlayerVipForUpdate,
} from "@/repositories/playerRepository";
import {
  countShareClaimsForAdmin,
  getCurrentShareClaim,
  getShareClaimStatus,
  listShareClaimsForAdmin,
  reviewPendingShareClaim,
  tryCreateShareClaim,
  type PlayerShareClaimRow,
} from "@/repositories/playerShareClaimsRepository";
import { getStoreItemByTypeAndDurationSeconds } from "@/repositories/storeItemsRepository";
import { lockUserAgainstDeletion } from "@/repositories/usersRepository";
import { publishPlayerNotification } from "@/services/notification";
import { givePermanentVipReward } from "@/services/permanentVipReward";
import { ShareClaimError } from "@/services/shareClaimError";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

export const SHARE_REWARD_REASON = "share_reward";

interface GetLoggedPlayerShareClaimParams {
  userId: string;
}

/** The claim is null when the player never sent one. */
export async function getLoggedPlayerShareClaim({
  userId,
}: GetLoggedPlayerShareClaimParams): Promise<{ claim: PlayerShareClaimRow | null }> {
  const player = await getPlayerIdByUserId({ db, userId });

  if (!player) {
    throw new ShareClaimError("player_not_found");
  }

  return { claim: await getCurrentShareClaim({ db, playerId: player.id }) };
}

interface CreateLoggedPlayerShareClaimParams {
  userId: string;
  /** Without the "@". */
  instagramHandle: string;
}

export async function createLoggedPlayerShareClaim({
  userId,
  instagramHandle,
}: CreateLoggedPlayerShareClaimParams): Promise<{ claim: PlayerShareClaimRow }> {
  return db.transaction(async (transaction) => {
    // Without it, a claim could be created after the deletion cleaned the others, and keep the Instagram account
    await lockUserAgainstDeletion({ db: transaction, userId });

    // The lock makes the claims of one player wait for each other, and for an approval in progress. So none is
    // created after the reward.
    const player = await getPlayerIdByUserIdForUpdate({ db: transaction, userId });

    if (!player) {
      throw new ShareClaimError("player_not_found");
    }

    const currentClaim = await getCurrentShareClaim({ db: transaction, playerId: player.id });

    switch (currentClaim?.status) {
      case "pending":
        throw new ShareClaimError("share_claim_already_pending");
      case "approved":
        throw new ShareClaimError("share_claim_already_approved");
    }

    const claim = await tryCreateShareClaim({
      db: transaction,
      playerId: player.id,
      instagramHandle,
    });

    // The player has no other claim, so only the Instagram account can have been refused
    if (!claim) {
      throw new ShareClaimError("instagram_handle_in_use");
    }

    return { claim };
  });
}

interface ShareClaimsPageParams extends Pagination {
  status?: ShareClaimStatus;
}

export async function getShareClaimsPage({ page, limit, ...filter }: ShareClaimsPageParams) {
  const [rows, total] = await Promise.all([
    listShareClaimsForAdmin({
      db,
      ...filter,
      limit,
      offset: getPaginationOffset({ page, limit }),
    }),
    countShareClaimsForAdmin({ db, ...filter }),
  ]);
  const claims = rows.map(({ player: { deletedAt, ...player }, ...claim }) => ({
    ...claim,
    player: { ...player, isDeleted: deletedAt !== null },
  }));

  return { claims, page, limit, total };
}

interface ReviewShareClaimParams {
  adminUserId: string;
  shareClaimId: string;
}

/**
 * The status, the VIP and the notification are saved together or not at all. Only the transaction that takes the
 * claim out of "pending" gives the VIP, so the approval can be repeated: `isRepeated` is true when another one
 * already gave it.
 */
export async function approveShareClaim({
  adminUserId,
  shareClaimId,
}: ReviewShareClaimParams): Promise<{ isRepeated: boolean }> {
  const notification = await db.transaction(async (transaction) => {
    const claim = await reviewPendingShareClaim({
      db: transaction,
      shareClaimId,
      adminUserId,
      status: "approved",
      rejectReason: null,
      reviewedAt: new Date(),
    });

    if (!claim) {
      if ((await getExistingStatus(shareClaimId, transaction)) === "approved") {
        return null;
      }

      throw new ShareClaimError("share_claim_not_pending");
    }

    // It is the lock that every change of the VIPs of a player takes first
    const player = await getPlayerVipForUpdate({ db: transaction, playerId: claim.playerId });

    if (!player) {
      throw new ShareClaimError("share_claim_player_deleted");
    }

    const vipItem = await getStoreItemByTypeAndDurationSeconds({
      db: transaction,
      itemType: "vip",
      durationSeconds: SHARE_REWARD_VIP_DURATION_SECONDS,
    });

    if (!vipItem) {
      console.error(
        `[share] VIP item not found in store_items. Claim not approved shareClaimId=${shareClaimId}`
      );
      throw new ShareClaimError("share_reward_item_missing");
    }

    return givePermanentVipReward({
      transaction,
      playerId: player.id,
      vipItemId: vipItem.id,
      vipDurationSeconds: SHARE_REWARD_VIP_DURATION_SECONDS,
      quantity: SHARE_REWARD_VIP_QUANTITY,
      reason: SHARE_REWARD_REASON,
    });
  });

  if (!notification) {
    return { isRepeated: true };
  }

  console.log(`[share] claim approved shareClaimId=${shareClaimId} adminUserId=${adminUserId}`);
  // Not awaited: a slow or unavailable Redis must not delay the answer.
  void publishPlayerNotification(notification);

  return { isRepeated: false };
}

interface RejectShareClaimParams extends ReviewShareClaimParams {
  /** The player reads it. */
  reason: string;
}

export async function rejectShareClaim({
  adminUserId,
  shareClaimId,
  reason,
}: RejectShareClaimParams): Promise<void> {
  const claim = await reviewPendingShareClaim({
    db,
    shareClaimId,
    adminUserId,
    status: "rejected",
    rejectReason: reason,
    reviewedAt: new Date(),
  });

  if (!claim) {
    await getExistingStatus(shareClaimId, db);
    throw new ShareClaimError("share_claim_not_pending");
  }

  console.log(`[share] claim rejected shareClaimId=${shareClaimId} adminUserId=${adminUserId}`);
}

async function getExistingStatus(
  shareClaimId: string,
  databaseClient: Parameters<typeof getShareClaimStatus>[0]["db"]
): Promise<ShareClaimStatus> {
  const status = await getShareClaimStatus({ db: databaseClient, shareClaimId });

  if (!status) {
    throw new ShareClaimError("share_claim_not_found");
  }

  return status;
}
