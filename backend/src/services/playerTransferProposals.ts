import {
  countPendingIncomingClubTransferProposals,
  listPendingIncomingClubTransferProposalsByTargetPlayerId,
  listPendingIncomingClubTransferProposalsWithClub,
} from "@/repositories/clubTransferProposalsRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { db } from "@/lib/drizzle";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

export interface GetLoggedPlayerPendingIncomingTransferProposalsParams {
  userId: string;
}

export async function getLoggedPlayerPendingIncomingTransferProposals({
  userId,
}: GetLoggedPlayerPendingIncomingTransferProposalsParams) {
  const player = await getPlayerIdByUserId({
    db,
    userId,
  });

  if (!player) {
    throw new Error("Player not found.");
  }

  const proposals = await listPendingIncomingClubTransferProposalsByTargetPlayerId({
    db,
    targetPlayerId: player.id,
    currentDate: new Date(),
  });

  return {
    proposals,
  };
}

interface GetLoggedPlayerTransferProposalsPageParams extends Pagination {
  userId: string;
}

export async function getLoggedPlayerTransferProposalsPage({
  userId,
  page,
  limit,
}: GetLoggedPlayerTransferProposalsPageParams) {
  const player = await getPlayerIdByUserId({
    db,
    userId,
  });

  if (!player) {
    throw new Error("Player not found.");
  }

  const currentDate = new Date();
  const [proposals, total] = await Promise.all([
    listPendingIncomingClubTransferProposalsWithClub({
      db,
      targetPlayerId: player.id,
      currentDate,
      limit,
      offset: getPaginationOffset({ page, limit }),
    }),
    countPendingIncomingClubTransferProposals({
      db,
      targetPlayerId: player.id,
      currentDate,
    }),
  ]);

  return {
    proposals,
    page,
    limit,
    total,
  };
}
