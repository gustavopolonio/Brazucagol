import { db } from "@/lib/drizzle";
import { getPlayerClubMembership } from "@/repositories/clubMembersRepository";
import { countTransferMarketClubs, listTransferMarketClubs } from "@/repositories/clubRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

interface GetTransferMarketClubsPageParams extends Pagination {
  userId: string;
  search: string | undefined;
}

export async function getTransferMarketClubsPage({
  userId,
  search,
  page,
  limit,
}: GetTransferMarketClubsPageParams) {
  const player = await getPlayerIdByUserId({
    db,
    userId,
  });

  if (!player) {
    throw new Error("Player not found.");
  }

  const membership = await getPlayerClubMembership({
    db,
    playerId: player.id,
  });

  if (!membership) {
    throw new Error("Player does not belong to any club.");
  }

  const [clubs, total] = await Promise.all([
    listTransferMarketClubs({
      playerClubId: membership.clubId,
      search,
      limit,
      offset: getPaginationOffset({ page, limit }),
    }),
    countTransferMarketClubs({ playerClubId: membership.clubId, search }),
  ]);

  return {
    clubs,
    page,
    limit,
    total,
  };
}
