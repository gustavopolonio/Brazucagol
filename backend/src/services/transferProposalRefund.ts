import { type Transaction } from "@/lib/drizzle";
import { upsertClubItemQuantityIncrease } from "@/repositories/clubItemsRepository";
import {
  resolveClubTransferProposal,
  type ClubTransferProposalRow,
} from "@/repositories/clubTransferProposalsRepository";

interface ResolveTransferProposalWithRefundProps {
  db: Transaction;
  proposal: Pick<ClubTransferProposalRow, "id" | "proposerClubId" | "transferPassItemId">;
  status: "denied" | "expired" | "cancelled";
  resolvedAt: Date;
}

/**
 * Closes a pending proposal and gives the reserved transfer pass back to the proposer club.
 * Only the transaction that moves the proposal out of "pending" refunds, so it happens once.
 */
export async function resolveTransferProposalWithRefund({
  db,
  proposal,
  status,
  resolvedAt,
}: ResolveTransferProposalWithRefundProps): Promise<void> {
  const resolvedProposal = await resolveClubTransferProposal({
    db,
    proposalId: proposal.id,
    status,
    resolvedAt,
  });

  if (!resolvedProposal) {
    throw new Error("Transfer proposal is already resolved.");
  }

  await upsertClubItemQuantityIncrease({
    db,
    clubId: proposal.proposerClubId,
    itemId: proposal.transferPassItemId,
    quantityToIncrease: 1,
  });
}
