import { type Transaction } from "@/lib/drizzle";
import {
  createThirdPlaceMatchIfMissing,
  getCupFinalBySemifinalIdForUpdate,
  listCupMatchResultsByIds,
  type CupMatchResultRow,
} from "@/repositories/cupRepository";

function getLoserClubId({ clubHomeId, clubAwayId, winnerClubId }: CupMatchResultRow): string {
  return winnerClubId === clubHomeId ? clubAwayId : clubHomeId;
}

interface EnsureThirdPlaceMatchProps {
  db: Transaction;
  matchId: string; // A cup match whose winner is already stored
}

// Creates the match between the two semifinal losers once both semifinals have a winner. Does nothing
// for the other cup matches. Cups with fewer than 4 clubs have fewer than 2 semifinals, so they never
// get a third-place match.
export async function ensureThirdPlaceMatch({
  db,
  matchId,
}: EnsureThirdPlaceMatchProps): Promise<void> {
  // The lock on the final makes concurrent finishers of the two semifinals wait for each other, so
  // the last one always sees both winners.
  const cupFinal = await getCupFinalBySemifinalIdForUpdate({ db, semifinalMatchId: matchId });

  if (!cupFinal?.homeFromMatchId || !cupFinal.awayFromMatchId) {
    return;
  }

  const semifinals = await listCupMatchResultsByIds({
    db,
    matchIds: [cupFinal.homeFromMatchId, cupFinal.awayFromMatchId],
  });

  if (semifinals.some((semifinal) => !semifinal.winnerClubId)) {
    return;
  }

  const homeSemifinal = semifinals.find((semifinal) => semifinal.id === cupFinal.homeFromMatchId);
  const awaySemifinal = semifinals.find((semifinal) => semifinal.id === cupFinal.awayFromMatchId);

  await createThirdPlaceMatchIfMissing({
    db,
    cupFinal,
    clubHomeId: getLoserClubId(homeSemifinal),
    clubAwayId: getLoserClubId(awaySemifinal),
  });
}
