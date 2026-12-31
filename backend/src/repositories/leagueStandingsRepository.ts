import { and, asc, desc, eq, gt, isNull, lte, max, or, sql } from "drizzle-orm";
import {
  clubMembers,
  clubs,
  competitions,
  leagueDivisions,
  leagueStandings,
  matches,
  type Club,
  type Competition,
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

export type PlayerLeagueTitleRow = { competitionName: Competition["name"] };

interface ListPlayerLeagueTitlesProps {
  db: Transaction | DbClient;
  playerId: string;
}

// One row per finished league whose first division was won by the club that the player was in when its
// last round started.
export async function listPlayerLeagueTitles({
  db,
  playerId,
}: ListPlayerLeagueTitlesProps): Promise<PlayerLeagueTitleRow[]> {
  const finishedLeagues = db
    .select({
      competitionId: matches.competitionId,
      lastRoundDate: max(matches.date).as("last_round_date"),
    })
    .from(matches)
    .where(eq(matches.type, "league"))
    .groupBy(matches.competitionId)
    .having(sql`bool_and(${matches.status} = 'finished')`)
    .as("finished_leagues");
  const champions = db
    .selectDistinctOn([leagueStandings.competitionId], {
      competitionId: leagueStandings.competitionId,
      clubId: leagueStandings.clubId,
    })
    .from(leagueStandings)
    .innerJoin(leagueDivisions, eq(leagueStandings.divisionId, leagueDivisions.id))
    .where(eq(leagueDivisions.divisionNumber, 1))
    .orderBy(leagueStandings.competitionId, ...STANDINGS_ORDER)
    .as("champions");

  return db
    .select({ competitionName: competitions.name })
    .from(finishedLeagues)
    .innerJoin(champions, eq(champions.competitionId, finishedLeagues.competitionId))
    .innerJoin(competitions, eq(competitions.id, finishedLeagues.competitionId))
    .innerJoin(
      clubMembers,
      and(
        eq(clubMembers.playerId, playerId),
        eq(clubMembers.clubId, champions.clubId),
        lte(clubMembers.joinedAt, finishedLeagues.lastRoundDate),
        or(isNull(clubMembers.leftAt), gt(clubMembers.leftAt, finishedLeagues.lastRoundDate))
      )
    )
    .orderBy(asc(competitions.name));
}
