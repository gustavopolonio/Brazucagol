import { env } from "@/env";
import { db } from "@/lib/drizzle";
import {
  getClubTransferProposalByIdForUpdate,
  listExpiredPendingClubTransferProposals,
} from "@/repositories/clubTransferProposalsRepository";
import { notifyClubLeaders } from "@/services/clubLeaderNotification";
import { createNotification } from "@/services/notification";
import { resolveTransferProposalWithRefund } from "@/services/transferProposalRefund";

async function expireTransferProposal(proposalId: string): Promise<void> {
  const transactionResult = await db.transaction(async (transaction) => {
    const proposal = await getClubTransferProposalByIdForUpdate({
      db: transaction,
      proposalId,
    });

    if (!proposal) {
      return null;
    }

    if (proposal.status !== "pending" || proposal.resolvedAt !== null) {
      return null;
    }

    const currentDate = new Date();
    if (proposal.expiresAt.getTime() >= currentDate.getTime()) {
      return null;
    }

    await resolveTransferProposalWithRefund({
      db: transaction,
      proposal,
      status: "expired",
      resolvedAt: currentDate,
    });

    console.log(
      `[transfer_proposal] expired proposalId=${proposal.id} proposerClubId=${proposal.proposerClubId} targetPlayerId=${proposal.targetPlayerId}`
    );

    return {
      proposalId: proposal.id,
      proposerClubId: proposal.proposerClubId,
      targetPlayerId: proposal.targetPlayerId,
      transferPassItemId: proposal.transferPassItemId,
    };
  });

  if (!transactionResult) {
    return;
  }

  await notifyClubLeaders({
    clubId: transactionResult.proposerClubId,
    notifyPlayer: createNotification,
    type: "transfer_pass_received",
    payload: {
      clubId: transactionResult.proposerClubId,
      itemId: transactionResult.transferPassItemId,
      quantity: 1,
      reason: "transfer_proposal_expired",
      proposalId: transactionResult.proposalId,
    },
  });

  await notifyClubLeaders({
    clubId: transactionResult.proposerClubId,
    notifyPlayer: createNotification,
    type: "transfer_proposal_denied",
    payload: {
      proposalId: transactionResult.proposalId,
      targetPlayerId: transactionResult.targetPlayerId,
      reason: "expired",
    },
  });
}

export async function runTransferProposalExpirationWorkerOnce(): Promise<void> {
  const currentDate = new Date();
  const expiredPendingProposals = await listExpiredPendingClubTransferProposals({
    db,
    currentDate,
  });

  for (const expiredPendingProposal of expiredPendingProposals) {
    try {
      await expireTransferProposal(expiredPendingProposal.id);
    } catch (error) {
      console.error(
        `[transfer_proposal] expiration failed proposalId=${expiredPendingProposal.id}`,
        error
      );
    }
  }
}

interface StartTransferProposalExpirationWorkerProps {
  intervalMilliseconds?: number;
}

export function startTransferProposalExpirationWorker({
  intervalMilliseconds = env.TRANSFER_PROPOSAL_EXPIRATION_WORKER_INTERVAL_MS,
}: StartTransferProposalExpirationWorkerProps = {}) {
  const runTick = async () => {
    try {
      await runTransferProposalExpirationWorkerOnce();
    } catch (error) {
      console.error("[transfer_proposal] expiration worker tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startTransferProposalExpirationWorker();
