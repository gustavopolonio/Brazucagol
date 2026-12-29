import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import {
  competitions,
  cupRounds,
  matches,
  type Competition,
  type CupRound,
  type Match,
} from "@/db/schema";
import { db, type Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

const FINAL_STAGE = 0;

export type CupMatchRow = Pick<
  Match,
  | "id"
  | "cupRoundId"
  | "homeFromMatchId"
  | "awayFromMatchId"
  | "winnerClubId"
  | "status"
  | "date"
  | "homeGoals"
  | "awayGoals"
> & {
  homeClubId: Match["clubHomeId"];
  awayClubId: Match["clubAwayId"];
  roundName: CupRound["name"];
  roundSlug: CupRound["slug"];
  roundStage: CupRound["stage"];
  roundTotalClubs: CupRound["totalClubs"];
};

export async function getCupMatches(cupId: string): Promise<CupMatchRow[]> {
  const cupMatches = await db
    .select({
      id: matches.id,
      cupRoundId: matches.cupRoundId,
      homeClubId: matches.clubHomeId,
      awayClubId: matches.clubAwayId,
      homeFromMatchId: matches.homeFromMatchId,
      awayFromMatchId: matches.awayFromMatchId,
      winnerClubId: matches.winnerClubId,
      status: matches.status,
      date: matches.date,
      homeGoals: matches.homeGoals,
      awayGoals: matches.awayGoals,
      roundName: cupRounds.name,
      roundSlug: cupRounds.slug,
      roundStage: cupRounds.stage,
      roundTotalClubs: cupRounds.totalClubs,
    })
    .from(matches)
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .where(and(eq(matches.competitionId, cupId), eq(matches.type, "cup")))
    .orderBy(desc(cupRounds.stage), asc(matches.bracketPosition), asc(matches.id));

  return cupMatches;
}

export type FinishedCupFinalRow = Pick<
  Match,
  "competitionId" | "clubHomeId" | "clubAwayId" | "winnerClubId"
> & {
  cupName: Competition["name"];
};

interface ListFinishedCupFinalsProps {
  db: Transaction | DbClient;
  seasonId?: string; // Every season when omitted
}

export async function listFinishedCupFinals({
  db,
  seasonId,
}: ListFinishedCupFinalsProps): Promise<FinishedCupFinalRow[]> {
  return db
    .select({
      competitionId: matches.competitionId,
      cupName: competitions.name,
      clubHomeId: matches.clubHomeId,
      clubAwayId: matches.clubAwayId,
      winnerClubId: matches.winnerClubId,
    })
    .from(matches)
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(
      and(
        eq(matches.type, "cup"),
        eq(cupRounds.stage, FINAL_STAGE),
        eq(matches.status, "finished"),
        isNotNull(matches.winnerClubId),
        seasonId ? eq(competitions.seasonId, seasonId) : undefined
      )
    );
}
