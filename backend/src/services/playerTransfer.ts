import { db } from "@/lib/drizzle";
import { getPlayerActiveClubMembershipForUpdate } from "@/repositories/clubMembersRepository";
import { listPendingClubTransferProposalsByTargetPlayerIdForUpdate } from "@/repositories/clubTransferProposalsRepository";
import { getClubByIdForUpdate } from "@/repositories/clubRepository";
import { insertPlayerItemUsageLog } from "@/repositories/itemUsageLogsRepository";
import {
  decrementPlayerItemQuantity,
  getPlayerOwnedItemByTypeForUpdate,
} from "@/repositories/playerItemsRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { unlockAchievement } from "@/services/achievements";
import { notifyClubLeaders } from "@/services/clubLeaderNotification";
import { lockClubRoundInProgress, transferPlayerToClub } from "@/services/clubMembershipTransfer";
import { resolveTransferProposalWithRefund } from "@/services/transferProposalRefund";
import { syncPlayerClubChatRoom } from "@/sockets/chatRooms";
import { syncPlayerClubRoom } from "@/sockets/clubRooms";

const TRANSFER_PASS_ITEM_TYPE = "transfer_pass";
const TRANSFER_PASS_SELF_TRANSFER_USAGE_REASON = "transfer_pass_self_transfer";

export interface UseTransferPassToJoinClubParams {
  userId: string;
  destinationClubId: string;
}

type PlayerTransferResult = {
  playerId: string;
  previousClubId: string;
  destinationClubId: string;
  takesEffectNextRound: boolean;
};

export async function useTransferPassToJoinClub({
  userId,
  destinationClubId,
}: UseTransferPassToJoinClubParams): Promise<PlayerTransferResult> {
  const transactionResult = await db.transaction(async (transaction) => {
    const player = await getPlayerIdByUserId({
      db: transaction,
      userId,
    });

    if (!player) {
      throw new Error("Player not found.");
    }

    const transferPassItem = await getPlayerOwnedItemByTypeForUpdate({
      db: transaction,
      playerId: player.id,
      itemType: TRANSFER_PASS_ITEM_TYPE,
    });

    if (!transferPassItem) {
      throw new Error("Player does not have enough transfer pass items.");
    }

    const playerClubMembership = await getPlayerActiveClubMembershipForUpdate({
      db: transaction,
      playerId: player.id,
    });

    if (!playerClubMembership) {
      throw new Error("Player does not belong to any club.");
    }

    if (playerClubMembership.clubId === destinationClubId) {
      throw new Error("Player already belongs to destination club.");
    }

    if (playerClubMembership.nextClubId) {
      throw new Error("Player already has a scheduled transfer.");
    }

    // Locked before the destination club, in the same order as the round finish (match, then club).
    const takesEffectNextRound = await lockClubRoundInProgress({
      db: transaction,
      clubId: playerClubMembership.clubId,
    });

    const destinationClub = await getClubByIdForUpdate({
      db: transaction,
      clubId: destinationClubId,
    });

    if (!destinationClub) {
      throw new Error("Destination club not found.");
    }

    const lockedPendingTransferProposals =
      await listPendingClubTransferProposalsByTargetPlayerIdForUpdate({
        db: transaction,
        targetPlayerId: player.id,
      });

    const consumedTransferPass = await decrementPlayerItemQuantity({
      db: transaction,
      playerId: player.id,
      itemId: transferPassItem.itemId,
      quantityToDecrease: 1,
    });

    if (!consumedTransferPass) {
      throw new Error("Unable to consume transfer pass item.");
    }

    const currentDate = new Date();
    await transferPlayerToClub({
      db: transaction,
      playerId: player.id,
      currentClubId: playerClubMembership.clubId,
      destinationClubId,
      takesEffectNextRound,
      currentDate,
    });

    await insertPlayerItemUsageLog({
      db: transaction,
      itemId: transferPassItem.itemId,
      playerId: player.id,
      quantityUsed: 1,
      reason: TRANSFER_PASS_SELF_TRANSFER_USAGE_REASON,
    });

    const deniedPendingProposals: Array<{
      proposalId: string;
      proposerClubId: string;
      transferPassItemId: string;
    }> = [];

    for (const pendingProposal of lockedPendingTransferProposals) {
      await resolveTransferProposalWithRefund({
        db: transaction,
        proposal: pendingProposal,
        status: "denied",
        resolvedAt: currentDate,
      });

      deniedPendingProposals.push({
        proposalId: pendingProposal.id,
        proposerClubId: pendingProposal.proposerClubId,
        transferPassItemId: pendingProposal.transferPassItemId,
      });
    }

    console.log(
      `[player_transfer] use_transfer_pass_to_join_club playerId=${player.id} previousClubId=${playerClubMembership.clubId} destinationClubId=${destinationClubId} transferPassItemId=${transferPassItem.itemId} takesEffectNextRound=${takesEffectNextRound} deniedPendingProposalsCount=${deniedPendingProposals.length}`
    );

    return {
      playerId: player.id,
      previousClubId: playerClubMembership.clubId,
      destinationClubId,
      takesEffectNextRound,
      deniedPendingProposals,
    };
  });

  await unlockAchievement(transactionResult.playerId, "first_transfer");
  await syncPlayerClubChatRoom(transactionResult.playerId);
  await syncPlayerClubRoom(transactionResult.playerId);

  await Promise.all(
    transactionResult.deniedPendingProposals.flatMap((deniedProposal) => [
      notifyClubLeaders({
        clubId: deniedProposal.proposerClubId,
        type: "transfer_pass_received",
        payload: {
          clubId: deniedProposal.proposerClubId,
          itemId: deniedProposal.transferPassItemId,
          quantity: 1,
          reason: "transfer_proposal_denied_target_self_transferred",
          proposalId: deniedProposal.proposalId,
          destinationClubId: transactionResult.destinationClubId,
        },
      }),
      notifyClubLeaders({
        clubId: deniedProposal.proposerClubId,
        type: "transfer_proposal_denied",
        payload: {
          proposalId: deniedProposal.proposalId,
          targetPlayerId: transactionResult.playerId,
          reason: "target_player_self_transferred",
          destinationClubId: transactionResult.destinationClubId,
        },
      }),
    ])
  );

  return {
    playerId: transactionResult.playerId,
    previousClubId: transactionResult.previousClubId,
    destinationClubId: transactionResult.destinationClubId,
    takesEffectNextRound: transactionResult.takesEffectNextRound,
  };
}
