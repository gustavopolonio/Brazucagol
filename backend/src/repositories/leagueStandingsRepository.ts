import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  clubs,
  leagueDivisions,
  leagueStandings,
  type Club,
  type LeagueDivision,
  type LeagueStanding,
} from "@/db/schema";
import { db, type Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

// Shared by the public table and the season rollover, so the table always shows who goes up or down.
const STANDINGS_ORDER = [
  desc(leagueStandings.points),
  desc(sql`${leagueStandings.goalsFor} - ${leagueStandings.goalsAgainst}`),
  desc(leagueStandings.goalsFor),
  asc(leagueStandings.clubId),
];

export type LeagueDivisionStandingRow = Pick<
  LeagueStanding,
  "points" | "matchesPlayed" | "wins" | "draws" | "defeats" | "goalsFor" | "goalsAgainst" | "clubId"
> & {
  clubName: Club["name"];
  clubLogoUrl: Club["logoUrl"];
};

const STANDING_COLUMNS = {
  points: leagueStandings.points,
  matchesPlayed: leagueStandings.matchesPlayed,
  wins: leagueStandings.wins,
  draws: leagueStandings.draws,
  defeats: leagueStandings.defeats,
  goalsFor: leagueStandings.goalsFor,
  goalsAgainst: leagueStandings.goalsAgainst,
  clubId: clubs.id,
  clubName: clubs.name,
  clubLogoUrl: clubs.logoUrl,
};

export async function getLeagueDivisionStandings(
  leagueId: string,
  divisionNumber: number
): Promise<LeagueDivisionStandingRow[]> {
  const standings = await db
    .select(STANDING_COLUMNS)
    .from(leagueStandings)
    .innerJoin(clubs, eq(leagueStandings.clubId, clubs.id))
    .innerJoin(leagueDivisions, eq(leagueStandings.divisionId, leagueDivisions.id))
    .where(
      and(
        eq(leagueStandings.competitionId, leagueId),
        eq(leagueDivisions.divisionNumber, divisionNumber)
      )
    )
    .orderBy(...STANDINGS_ORDER);

  return standings;
}

export type LeagueStandingRow = LeagueDivisionStandingRow & Pick<LeagueDivision, "divisionNumber">;

// Every division of the league, best club first inside each division.
export async function listLeagueStandings(leagueId: string): Promise<LeagueStandingRow[]> {
  return db
    .select({ ...STANDING_COLUMNS, divisionNumber: leagueDivisions.divisionNumber })
    .from(leagueStandings)
    .innerJoin(clubs, eq(leagueStandings.clubId, clubs.id))
    .innerJoin(leagueDivisions, eq(leagueStandings.divisionId, leagueDivisions.id))
    .where(eq(leagueStandings.competitionId, leagueId))
    .orderBy(asc(leagueDivisions.divisionNumber), ...STANDINGS_ORDER);
}

export type LeagueFinalStandingRow = Pick<LeagueStanding, "clubId"> &
  Pick<LeagueDivision, "divisionNumber">;

interface ListLeagueFinalStandingsProps {
  db: Transaction | DbClient;
  competitionId: string;
}

// Every division of the league, best club first inside each division.
export async function listLeagueFinalStandings({
  db,
  competitionId,
}: ListLeagueFinalStandingsProps): Promise<LeagueFinalStandingRow[]> {
  return db
    .select({
      clubId: leagueStandings.clubId,
      divisionNumber: leagueDivisions.divisionNumber,
    })
    .from(leagueStandings)
    .innerJoin(leagueDivisions, eq(leagueStandings.divisionId, leagueDivisions.id))
    .where(eq(leagueStandings.competitionId, competitionId))
    .orderBy(asc(leagueDivisions.divisionNumber), ...STANDINGS_ORDER);
}
