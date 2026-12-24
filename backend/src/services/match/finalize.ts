import { randomInt } from "node:crypto";
import { Transaction } from "@/lib/drizzle";
import {
  FinalizableMatch,
  aggregatePlayerTotalStatsForMatch,
  applyLeagueStandingsForMatch,
  ensureCupWinnerPropagation,
  lockRoundMatchesForFinalize,
  updateMatchWinner,
} from "@/repositories/matchFinalizationRepository";

type FinalizeMatchProps = {
  db: Transaction;
  match: FinalizableMatch;
};

function flipCoinForCupWinner(match: FinalizableMatch): string | null {
  const winnerClubId = randomInt(2) === 0 ? match.clubHomeId : match.clubAwayId;

  console.log(`Cup match ${match.id} ended in a draw. Coin flip winner club: ${winnerClubId}.`);

  return winnerClubId;
}

export async function finalizeMatch({ db, match }: FinalizeMatchProps) {
  if (match.type === "cup") {
    if (!match.clubHomeId || !match.clubAwayId) {
      throw new Error(`Cup match ${match.id} is missing clubs to finalize.`);
    }
  }

  if (match.type === "league") {
    if (!match.competitionId || !match.divisionId || !match.clubHomeId || !match.clubAwayId) {
      throw new Error(`League match ${match.id} is missing required identifiers to finalize.`);
    }
  }

  let winnerClubId =
    match.homeGoals > match.awayGoals
      ? match.clubHomeId
      : match.awayGoals > match.homeGoals
        ? match.clubAwayId
        : null;

  if (match.type === "cup" && !winnerClubId) {
    // Idempotency: a winner already stored for this match is kept, so the coin is flipped only once.
    winnerClubId = match.winnerClubId ?? flipCoinForCupWinner(match);
  }

  await updateMatchWinner({
    db,
    matchId: match.id,
    winnerClubId: winnerClubId,
  });

  await aggregatePlayerTotalStatsForMatch({ db, matchId: match.id });

  if (match.type === "league") {
    await applyLeagueStandingsForMatch({ db, matchId: match.id });
  }

  if (match.type === "cup") {
    await ensureCupWinnerPropagation({
      db,
      matchId: match.id,
      winnerClubId: winnerClubId!,
    });
  }
}

type FinalizeRoundMatchesProps = {
  db: Transaction;
  roundDate: Date;
  lockedMatches?: FinalizableMatch[];
};

export async function finalizeRoundMatches({
  db,
  roundDate,
  lockedMatches,
}: FinalizeRoundMatchesProps) {
  const matchesToFinalize = lockedMatches ?? (await lockRoundMatchesForFinalize({ db, roundDate }));

  for (const match of matchesToFinalize) {
    await finalizeMatch({ db, match });
  }

  return matchesToFinalize.length;
}
