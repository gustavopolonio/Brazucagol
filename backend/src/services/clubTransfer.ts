import { TRANSFER_PROPOSAL_LIFETIME_SECONDS } from "@/config/transfers";
import { db } from "@/lib/drizzle";
import { decrementClubItemQuantity } from "@/repositories/clubItemsRepository";
import {
  getPlayerActiveClubMembershipForUpdate,
  lockActiveClubMembershipsByPlayerIds,
} from "@/repositories/clubMembersRepository";
import {
  createClubTransferProposal,
  getClubTransferProposalById,
  getClubTransferProposalByIdForUpdate,
  hasPendingClubTransferProposal,
  listPendingClubTransferProposalsByTargetPlayerIdForUpdate,
  resolveClubTransferProposal,
} from "@/repositories/clubTransferProposalsRepository";
import { insertClubItemUsageLog } from "@/repositories/itemUsageLogsRepository";
import { getPlayerById } from "@/repositories/playerRepository";
import { getStoreItemById } from "@/repositories/storeItemsRepository";
import { unlockAchievement } from "@/services/achievements";
import { assertClubLeaderRoleAccess } from "@/services/clubAccess";
import { notifyClubLeaders } from "@/services/clubLeaderNotification";
import { lockClubRoundInProgress, transferPlayerToClub } from "@/services/clubMembershipTransfer";
import { createAndDeliverNotificationBestEffort } from "@/services/notification";
import { resolveTransferProposalWithRefund } from "@/services/transferProposalRefund";
import { syncPlayerClubChatRoom } from "@/sockets/chatRooms";
import { syncPlayerClubRoom } from "@/sockets/clubRooms";

const TRANSFER_PASS_ITEM_TYPE = "transfer_pass";
const TRANSFER_PROPOSAL_ACCEPTED_USAGE_REASON = "transfer_proposal_accepted";

export interface CreateTransferProposalParams {
  actorPlayerId: string;
  targetPlayerId: string;
  transferPassItemId: string;
}

export interface AcceptTransferProposalParams {
  proposalId: string;
  targetPlayerId: string;
}

export interface DenyTransferProposalParams {
  proposalId: string;
  targetPlayerId: string;
}

export interface CancelTransferProposalParams {
  proposalId: string;
  actorPlayerId: string;
}

type ClubTransferResult = {
  proposalId: string;
};

type AcceptTransferProposalResult = ClubTransferResult & {
  takesEffectNextRound: boolean;
};

function resolveProposalExpirationDate(currentDate: Date): Date {
  return new Date(currentDate.getTime() + TRANSFER_PROPOSAL_LIFETIME_SECONDS * 1000);
}

export async function createTransferProposal({
  actorPlayerId,
  targetPlayerId,
  transferPassItemId,
}: CreateTransferProposalParams): Promise<ClubTransferResult> {
  if (actorPlayerId === targetPlayerId) {
    throw new Error("Actor cannot propose transfer to itself.");
  }

  const transactionResult = await db.transaction(async (transaction) => {
    await lockActiveClubMembershipsByPlayerIds({
      db: transaction,
      playerIds: [actorPlayerId, targetPlayerId],
    });

    const actorClubMembership = await getPlayerActiveClubMembershipForUpdate({
      db: transaction,
      playerId: actorPlayerId,
    });

    if (!actorClubMembership) {
      throw new Error("Actor player does not belong to any club.");
    }

    assertClubLeaderRoleAccess(
      actorClubMembership.role,
      "Actor does not have permission to propose transfers."
    );

    const targetPlayer = await getPlayerById({
      db: transaction,
      playerId: targetPlayerId,
    });

    if (!targetPlayer) {
      throw new Error("Target player not found.");
    }

    const targetClubMembership = await getPlayerActiveClubMembershipForUpdate({
      db: transaction,
      playerId: targetPlayerId,
    });

    if (!targetClubMembership) {
      throw new Error("Target player does not belong to any club.");
    }

    if (actorClubMembership.clubId === targetClubMembership.clubId) {
      throw new Error("Actor cannot propose transfer to own club.");
    }

    if (targetClubMembership.nextClubId) {
      throw new Error("Target player already has a scheduled transfer.");
    }

    const hasPendingProposal = await hasPendingClubTransferProposal({
      db: transaction,
      proposerClubId: actorClubMembership.clubId,
      targetPlayerId,
    });

    if (hasPendingProposal) {
      throw new Error("Club already has a pending transfer proposal for this player.");
    }

    const transferPassItem = await getStoreItemById({
      db: transaction,
      storeItemId: transferPassItemId,
    });

    if (!transferPassItem) {
      throw new Error("Transfer pass item not found.");
    }

    if (transferPassItem.type !== TRANSFER_PASS_ITEM_TYPE) {
      throw new Error("Provided item is not a transfer pass.");
    }

    const currentDate = new Date();
    const proposalExpiresAt = resolveProposalExpirationDate(currentDate);
    const proposal = await createClubTransferProposal({
      db: transaction,
      proposerClubId: actorClubMembership.clubId,
      targetPlayerCurrentClubId: targetClubMembership.clubId,
      actorPlayerId,
      targetPlayerId,
      transferPassItemId,
      expiresAt: proposalExpiresAt,
    });

    // Reserved after the insert, which locks the club row: club purchases lock club, then item.
    const reservedTransferPass = await decrementClubItemQuantity({
      db: transaction,
      clubId: actorClubMembership.clubId,
      itemId: transferPassItemId,
      quantityToDecrease: 1,
    });

    if (!reservedTransferPass) {
      throw new Error("Club does not have enough transfer pass items.");
    }

    console.log(
      `[club_transfer] create_transfer_proposal proposalId=${proposal.id} actorPlayerId=${actorPlayerId} targetPlayerId=${targetPlayerId} proposerClubId=${actorClubMembership.clubId} targetPlayerCurrentClubId=${targetClubMembership.clubId} transferPassItemId=${transferPassItemId}`
    );

    return {
      proposalId: proposal.id,
      targetPlayerId,
      actorPlayerId,
      proposerClubId: actorClubMembership.clubId,
      proposalExpiresAt,
    };
  });

  await createAndDeliverNotificationBestEffort({
    playerId: transactionResult.targetPlayerId,
    type: "transfer_proposal_received",
    payload: {
      proposalId: transactionResult.proposalId,
      fromClubId: transactionResult.proposerClubId,
      expiresAt: transactionResult.proposalExpiresAt,
      actorPlayerId: transactionResult.actorPlayerId,
    },
  });

  return {
    proposalId: transactionResult.proposalId,
  };
}

export async function acceptTransferProposal({
  proposalId,
  targetPlayerId,
}: AcceptTransferProposalParams): Promise<AcceptTransferProposalResult> {
  const existingProposal = await getClubTransferProposalById({
    db,
    proposalId,
  });

  if (!existingProposal) {
    throw new Error("Transfer proposal not found.");
  }

  if (existingProposal.targetPlayerId !== targetPlayerId) {
    throw new Error("Only proposal target player can accept this transfer.");
  }

  const transactionResult = await db.transaction(async (transaction) => {
    const currentDate = new Date();
    if (currentDate.getTime() > existingProposal.expiresAt.getTime()) {
      throw new Error("Transfer proposal is expired.");
    }

    const targetClubMembership = await getPlayerActiveClubMembershipForUpdate({
      db: transaction,
      playerId: targetPlayerId,
    });

    if (
      !targetClubMembership ||
      targetClubMembership.clubId !== existingProposal.targetPlayerCurrentClubId
    ) {
      throw new Error("Target player does not belong to original club anymore.");
    }

    const lockedPendingTargetProposals =
      await listPendingClubTransferProposalsByTargetPlayerIdForUpdate({
        db: transaction,
        targetPlayerId,
      });

    const selectedProposal = lockedPendingTargetProposals.find(
      (pendingProposal) => pendingProposal.id === proposalId
    );

    if (!selectedProposal) {
      throw new Error("Transfer proposal is already resolved.");
    }

    if (targetClubMembership.nextClubId) {
      throw new Error("Target player already has a scheduled transfer.");
    }

    const takesEffectNextRound = await lockClubRoundInProgress({
      db: transaction,
      clubId: targetClubMembership.clubId,
    });

    await transferPlayerToClub({
      db: transaction,
      playerId: targetPlayerId,
      currentClubId: targetClubMembership.clubId,
      destinationClubId: selectedProposal.proposerClubId,
      takesEffectNextRound,
      currentDate,
    });

    const acceptedProposal = await resolveClubTransferProposal({
      db: transaction,
      proposalId,
      status: "accepted",
      resolvedAt: currentDate,
    });

    if (!acceptedProposal) {
      throw new Error("Unable to resolve transfer proposal as accepted.");
    }

    await insertClubItemUsageLog({
      db: transaction,
      itemId: selectedProposal.transferPassItemId,
      clubId: selectedProposal.proposerClubId,
      quantityUsed: 1,
      reason: TRANSFER_PROPOSAL_ACCEPTED_USAGE_REASON,
    });

    const deniedCompetingProposals: Array<{
      proposalId: string;
      proposerClubId: string;
      transferPassItemId: string;
    }> = [];

    for (const competingProposal of lockedPendingTargetProposals) {
      if (competingProposal.id === proposalId) {
        continue;
      }

      await resolveTransferProposalWithRefund({
        db: transaction,
        proposal: competingProposal,
        status: "denied",
        resolvedAt: currentDate,
      });

      deniedCompetingProposals.push({
        proposalId: competingProposal.id,
        proposerClubId: competingProposal.proposerClubId,
        transferPassItemId: competingProposal.transferPassItemId,
      });
    }

    console.log(
      `[club_transfer] accept_transfer_proposal proposalId=${proposalId} targetPlayerId=${targetPlayerId} proposerClubId=${selectedProposal.proposerClubId} targetPlayerCurrentClubId=${selectedProposal.targetPlayerCurrentClubId} takesEffectNextRound=${takesEffectNextRound} deniedCompetingProposalsCount=${deniedCompetingProposals.length}`
    );

    return {
      proposalId,
      targetPlayerId,
      previousClubId: selectedProposal.targetPlayerCurrentClubId,
      newClubId: selectedProposal.proposerClubId,
      takesEffectNextRound,
      deniedCompetingProposals,
    };
  });

  await unlockAchievement(targetPlayerId, "first_transfer");
  await syncPlayerClubChatRoom(transactionResult.targetPlayerId);
  await syncPlayerClubRoom(transactionResult.targetPlayerId);

  await notifyClubLeaders({
    clubId: transactionResult.newClubId,
    type: "transfer_proposal_accepted",
    payload: {
      proposalId: transactionResult.proposalId,
      targetPlayerId: transactionResult.targetPlayerId,
      takesEffectNextRound: transactionResult.takesEffectNextRound,
    },
  });

  await createAndDeliverNotificationBestEffort({
    playerId: transactionResult.targetPlayerId,
    type: "system",
    payload: {
      message: "Transfer proposal accepted.",
      proposalId: transactionResult.proposalId,
      previousClubId: transactionResult.previousClubId,
      newClubId: transactionResult.newClubId,
      takesEffectNextRound: transactionResult.takesEffectNextRound,
    },
  });

  await Promise.all(
    transactionResult.deniedCompetingProposals.flatMap((deniedProposal) => [
      notifyClubLeaders({
        clubId: deniedProposal.proposerClubId,
        type: "transfer_pass_received",
        payload: {
          clubId: deniedProposal.proposerClubId,
          itemId: deniedProposal.transferPassItemId,
          quantity: 1,
          reason: "transfer_proposal_denied_other_accepted",
          proposalId: deniedProposal.proposalId,
          acceptedProposalId: transactionResult.proposalId,
        },
      }),
      notifyClubLeaders({
        clubId: deniedProposal.proposerClubId,
        type: "transfer_proposal_denied",
        payload: {
          proposalId: deniedProposal.proposalId,
          targetPlayerId: transactionResult.targetPlayerId,
          reason: "another_proposal_accepted",
          acceptedProposalId: transactionResult.proposalId,
        },
      }),
    ])
  );

  return {
    proposalId: transactionResult.proposalId,
    takesEffectNextRound: transactionResult.takesEffectNextRound,
  };
}

export async function denyTransferProposal({
  proposalId,
  targetPlayerId,
}: DenyTransferProposalParams): Promise<ClubTransferResult> {
  const transactionResult = await db.transaction(async (transaction) => {
    const proposal = await getClubTransferProposalByIdForUpdate({
      db: transaction,
      proposalId,
    });

    if (!proposal) {
      throw new Error("Transfer proposal not found.");
    }

    if (proposal.targetPlayerId !== targetPlayerId) {
      throw new Error("Only proposal target player can deny this transfer.");
    }

    if (proposal.status !== "pending" || proposal.resolvedAt !== null) {
      throw new Error("Transfer proposal is already resolved.");
    }

    await resolveTransferProposalWithRefund({
      db: transaction,
      proposal,
      status: "denied",
      resolvedAt: new Date(),
    });

    console.log(
      `[club_transfer] deny_transfer_proposal proposalId=${proposalId} targetPlayerId=${targetPlayerId} proposerClubId=${proposal.proposerClubId}`
    );

    return {
      proposalId,
      proposerClubId: proposal.proposerClubId,
      targetPlayerId,
      transferPassItemId: proposal.transferPassItemId,
    };
  });

  await notifyClubLeaders({
    clubId: transactionResult.proposerClubId,
    type: "transfer_pass_received",
    payload: {
      clubId: transactionResult.proposerClubId,
      itemId: transactionResult.transferPassItemId,
      quantity: 1,
      reason: "transfer_proposal_denied",
      proposalId: transactionResult.proposalId,
    },
  });

  await notifyClubLeaders({
    clubId: transactionResult.proposerClubId,
    type: "transfer_proposal_denied",
    payload: {
      proposalId: transactionResult.proposalId,
      targetPlayerId: transactionResult.targetPlayerId,
      reason: "denied",
    },
  });

  return {
    proposalId: transactionResult.proposalId,
  };
}

// The club is the sender: any current leader can cancel, not only who created the proposal.
export async function cancelTransferProposal({
  proposalId,
  actorPlayerId,
}: CancelTransferProposalParams): Promise<ClubTransferResult> {
  return db.transaction(async (transaction) => {
    const actorClubMembership = await getPlayerActiveClubMembershipForUpdate({
      db: transaction,
      playerId: actorPlayerId,
    });

    const proposal = await getClubTransferProposalByIdForUpdate({
      db: transaction,
      proposalId,
    });

    if (!proposal) {
      throw new Error("Transfer proposal not found.");
    }

    if (actorClubMembership?.clubId !== proposal.proposerClubId) {
      throw new Error("Only the proposer club can cancel this transfer.");
    }

    assertClubLeaderRoleAccess(
      actorClubMembership.role,
      "Actor does not have permission to cancel transfer proposals."
    );

    if (proposal.status !== "pending" || proposal.resolvedAt !== null) {
      throw new Error("Transfer proposal is already resolved.");
    }

    await resolveTransferProposalWithRefund({
      db: transaction,
      proposal,
      status: "cancelled",
      resolvedAt: new Date(),
    });

    console.log(
      `[club_transfer] cancel_transfer_proposal proposalId=${proposalId} actorPlayerId=${actorPlayerId} proposerClubId=${proposal.proposerClubId} targetPlayerId=${proposal.targetPlayerId}`
    );

    return {
      proposalId,
    };
  });
}
