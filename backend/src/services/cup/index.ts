import { type CupRules } from "@/config/cupRules";
import { Transaction } from "@/lib/drizzle";
import {
  hasCompetitionMatches,
  insertMatch,
  listCupRounds,
} from "@/repositories/competitionSetupRepository";
import { createCompetition } from "@/services/competition";
import { nearestPowerOfTwoCeil, shuffle } from "@/utils";

type BracketMatch = {
  clubHomeId?: string; // club id (uuid)
  clubAwayId?: string; // club id (uuid)
  homeFromMatchIndex?: number; // match index (it insn't the value to be persisted on DB yet)
  awayFromMatchIndex?: number; // match index (it insn't the value to be persisted on DB yet)
};

type BracketRound = {
  totalClubs: number;
  matches: BracketMatch[];
};

export type CupBracket = {
  rounds: BracketRound[];
};

interface BuildFixedCupBracketProps {
  clubIds: string[];
}

export function buildFixedCupBracket({ clubIds }: BuildFixedCupBracketProps): CupBracket {
  console.log("Building fixed cup bracket...");

  const totalClubs = clubIds.length;

  if (totalClubs < 2) throw new Error("At least 2 clubs are required to build a cup bracket");

  // Cup needs power of two clubs total
  const totalClubsTargetSize = nearestPowerOfTwoCeil(totalClubs);
  // byes: clubs that won't play first round
  const byes = totalClubsTargetSize - totalClubs;

  const rounds: BracketRound[] = [];

  // --------------------
  // FIRST ROUND (may include byes)
  // --------------------

  const byeClubs = clubIds.slice(0, byes);
  const clubsToPlayFirstRound = clubIds.slice(byes);
  const firstRoundMatches: BracketMatch[] = [];

  // Matches with known clubs
  for (let clubIndex = 0; clubIndex < clubsToPlayFirstRound.length; clubIndex += 2) {
    firstRoundMatches.push({
      clubHomeId: clubsToPlayFirstRound[clubIndex],
      clubAwayId: clubsToPlayFirstRound[clubIndex + 1],
    });
  }

  rounds.push({
    totalClubs: totalClubsTargetSize,
    matches: firstRoundMatches,
  });

  // --------------------
  // NEXT ROUNDS (matches with unknown clubs yet)
  // --------------------

  let previousRoundMatchesCount = firstRoundMatches.length;
  let currentParticipantsCount = previousRoundMatchesCount + byes;
  let previousRoundIndex = 0;

  while (currentParticipantsCount > 1) {
    const roundMatches: BracketMatch[] = [];

    let matchIndex = 0; // Used to map: index → matchId → winnerClubId

    // Inject bye clubs (only once)
    if (byeClubs.length && previousRoundIndex === 0) {
      // Each bye club faces a first round winner while there are winners left
      const byeClubsFacingWinners = byeClubs.slice(0, previousRoundMatchesCount);
      const byeClubsFacingEachOther = byeClubs.slice(previousRoundMatchesCount);

      for (const byeClub of byeClubsFacingWinners) {
        roundMatches.push({
          clubHomeId: byeClub,
          awayFromMatchIndex: matchIndex++,
        });
      }

      // More byes than first round matches: the remaining bye clubs (always an even number) face each other
      for (let clubIndex = 0; clubIndex < byeClubsFacingEachOther.length; clubIndex += 2) {
        roundMatches.push({
          clubHomeId: byeClubsFacingEachOther[clubIndex],
          clubAwayId: byeClubsFacingEachOther[clubIndex + 1],
        });
      }

      previousRoundIndex++;
    }

    // Inject not known clubs
    while (matchIndex < previousRoundMatchesCount) {
      roundMatches.push({
        homeFromMatchIndex: matchIndex++,
        awayFromMatchIndex: matchIndex++,
      });
    }

    rounds.push({
      totalClubs: currentParticipantsCount,
      matches: roundMatches,
    });

    previousRoundMatchesCount = roundMatches.length;
    currentParticipantsCount = roundMatches.length;
  }

  console.log("Builded fixed cup bracket...");

  return { rounds };
}

interface PersistCupMatchesProps {
  db: Transaction;
  competitionId: string;
  bracket: CupBracket;
}

export async function persistCupMatches({ db, competitionId, bracket }: PersistCupMatchesProps) {
  console.log("Persisting cup matches...");

  // Check if competition already has matches
  if (await hasCompetitionMatches({ db, competitionId }))
    throw new Error(`Competition already has matches, competition id: ${competitionId}`);

  // Get cup rounds from DB
  const cupRoundsFromDB = await listCupRounds({ db });

  const cupRoundIdByTotalClubs = new Map(
    cupRoundsFromDB.map((round) => [round.totalClubs, round.id])
  );

  // This will store inserted match IDs by round index
  const insertedMatchIdsByRound: string[][] = [];

  // Iterate cup rounds in order
  for (let roundIndex = 0; roundIndex < bracket.rounds.length; roundIndex++) {
    const round = bracket.rounds[roundIndex];
    const cupRoundId = cupRoundIdByTotalClubs.get(round.totalClubs);

    if (!cupRoundId) throw new Error(`Cup round not found for totalClubs = ${round.totalClubs}`);

    const insertedMatchIds: string[] = [];

    // Persist matches of current round
    for (let matchIndex = 0; matchIndex < round.matches.length; matchIndex++) {
      const match = round.matches[matchIndex];
      const createdMatchId = await insertMatch({
        db,
        match: {
          competitionId,
          cupRoundId,
          type: "cup",
          bracketPosition: matchIndex,

          // Known clubs (first cup round or bye injection)
          clubHomeId: match.clubHomeId ?? null,
          clubAwayId: match.clubAwayId ?? null,

          // Not known clubs (dependencies from previous round)
          homeFromMatchId:
            match.homeFromMatchIndex !== undefined
              ? insertedMatchIdsByRound[roundIndex - 1][match.homeFromMatchIndex]
              : null,

          awayFromMatchId:
            match.awayFromMatchIndex !== undefined
              ? insertedMatchIdsByRound[roundIndex - 1][match.awayFromMatchIndex]
              : null,
        },
      });

      insertedMatchIds.push(createdMatchId);
    }

    // Save IDs for dependency resolution in next round
    insertedMatchIdsByRound.push(insertedMatchIds);
  }

  console.log("Cup matches persisted successfully");
}

interface BootstrapCupProps {
  db: Transaction;
  seasonId: string;
  cupName: string;
  cupRules: CupRules;
  clubIds: string[];
}

export async function bootstrapCup({ clubIds, ...cupProps }: BootstrapCupProps) {
  const { cup } = await createDrawnCup({ ...cupProps, drawnClubIds: shuffle(clubIds) });

  return cup;
}

interface CreateDrawnCupProps {
  db: Transaction;
  seasonId: string;
  cupName: string;
  cupRules: CupRules;
  drawnClubIds: string[]; // In the order of the draw, which decides the whole bracket
}

export async function createDrawnCup({
  db,
  seasonId,
  cupName,
  cupRules,
  drawnClubIds,
}: CreateDrawnCupProps) {
  const cup = await createCompetition({
    db,
    seasonId,
    competitionName: cupName,
    competitionType: "cup",
    cupRules,
  });

  const bracket = buildFixedCupBracket({ clubIds: drawnClubIds });
  await persistCupMatches({ db, competitionId: cup.id, bracket });

  return { cup, bracket };
}
