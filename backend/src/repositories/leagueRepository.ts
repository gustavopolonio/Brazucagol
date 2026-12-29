import { and, asc, eq, inArray } from "drizzle-orm";
import {
  competitionClubs,
  competitions,
  leagueDivisions,
  matches,
  type Competition,
  type CompetitionClub,
  type LeagueDivision,
  type Match,
} from "@/db/schema";
import { db } from "@/lib/drizzle";

export type LeagueMatchRow = Pick<
  Match,
  | "id"
  | "competitionId"
  | "divisionId"
  | "leagueRound"
  | "status"
  | "date"
  | "homeGoals"
  | "awayGoals"
> & {
  homeClubId: Match["clubHomeId"];
  awayClubId: Match["clubAwayId"];
};

export async function getLeagueById(leagueId: string): Promise<Competition | undefined> {
  const league = await db.query.competitions.findFirst({
    where: and(eq(competitions.id, leagueId), eq(competitions.type, "league")),
  });

  return league;
}

export async function getLeagueMatches(
  leagueId: string,
  divisionNumber: number
): Promise<LeagueMatchRow[]> {
  const division = await db.query.leagueDivisions.findFirst({
    where: and(
      eq(leagueDivisions.competitionId, leagueId),
      eq(leagueDivisions.divisionNumber, divisionNumber)
    ),
  });

  if (!division) return [];

  const leagueMatches = await db
    .select({
      id: matches.id,
      competitionId: matches.competitionId,
      divisionId: matches.divisionId,
      leagueRound: matches.leagueRound,
      homeClubId: matches.clubHomeId,
      awayClubId: matches.clubAwayId,
      status: matches.status,
      date: matches.date,
      homeGoals: matches.homeGoals,
      awayGoals: matches.awayGoals,
    })
    .from(matches)
    .where(
      and(
        eq(matches.competitionId, leagueId),
        eq(matches.divisionId, division.id),
        eq(matches.type, "league")
      )
    )
    .orderBy(asc(matches.leagueRound), asc(matches.createdAt));

  return leagueMatches;
}

export type LeagueDivisionRow = Pick<LeagueDivision, "competitionId" | "divisionNumber" | "name">;

export async function listLeagueDivisions(leagueIds: string[]): Promise<LeagueDivisionRow[]> {
  return db
    .select({
      competitionId: leagueDivisions.competitionId,
      divisionNumber: leagueDivisions.divisionNumber,
      name: leagueDivisions.name,
    })
    .from(leagueDivisions)
    .where(inArray(leagueDivisions.competitionId, leagueIds))
    .orderBy(asc(leagueDivisions.divisionNumber));
}

export type ClubDivisionRow = Pick<CompetitionClub, "clubId"> &
  Pick<LeagueDivision, "divisionNumber" | "name">;

interface ListClubDivisionsInSeasonProps {
  seasonId: string;
  clubIds: string[];
}

export async function listClubDivisionsInSeason({
  seasonId,
  clubIds,
}: ListClubDivisionsInSeasonProps): Promise<ClubDivisionRow[]> {
  return db
    .select({
      clubId: competitionClubs.clubId,
      divisionNumber: leagueDivisions.divisionNumber,
      name: leagueDivisions.name,
    })
    .from(competitionClubs)
    .innerJoin(competitions, eq(competitionClubs.competitionId, competitions.id))
    .innerJoin(leagueDivisions, eq(competitionClubs.divisionId, leagueDivisions.id))
    .where(and(eq(competitions.seasonId, seasonId), inArray(competitionClubs.clubId, clubIds)));
}
