import { asc, count, eq, inArray, sql } from "drizzle-orm";
import {
  competitionClubs,
  competitions,
  cupRounds,
  leagueDivisions,
  leagueStandings,
  matches,
  type Competition,
  type CupRound,
  type LeagueDivision,
  type NewCompetition,
  type NewCompetitionClub,
  type NewCupRound,
  type NewLeagueDivision,
  type NewLeagueStanding,
  type NewMatch,
} from "@/db/schema";
import { type Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

interface InsertCompetitionProps {
  db: Transaction;
  competition: NewCompetition;
}

export async function insertCompetition({
  db,
  competition,
}: InsertCompetitionProps): Promise<Competition> {
  const [createdCompetition] = await db.insert(competitions).values(competition).returning();

  return createdCompetition;
}

interface CompetitionProps {
  db: Transaction;
  competitionId: string;
}

// Deletes its divisions, standings, clubs, matches and squads too.
export async function deleteCompetition({ db, competitionId }: CompetitionProps): Promise<void> {
  await db.delete(competitions).where(eq(competitions.id, competitionId));
}

interface InsertLeagueDivisionsProps {
  db: Transaction;
  divisions: NewLeagueDivision[];
}

export async function insertLeagueDivisions({
  db,
  divisions,
}: InsertLeagueDivisionsProps): Promise<Pick<LeagueDivision, "id" | "divisionNumber">[]> {
  return db
    .insert(leagueDivisions)
    .values(divisions)
    .returning({ id: leagueDivisions.id, divisionNumber: leagueDivisions.divisionNumber });
}

interface InsertCompetitionClubsProps {
  db: Transaction;
  clubs: NewCompetitionClub[];
}

export async function insertCompetitionClubs({
  db,
  clubs,
}: InsertCompetitionClubsProps): Promise<void> {
  await db.insert(competitionClubs).values(clubs);
}

export async function hasLeagueStandings({
  db,
  competitionId,
}: CompetitionProps): Promise<boolean> {
  const rows = await db
    .select({ id: leagueStandings.id })
    .from(leagueStandings)
    .where(eq(leagueStandings.competitionId, competitionId))
    .limit(1);

  return rows.length > 0;
}

interface InsertLeagueStandingsProps {
  db: Transaction;
  standings: NewLeagueStanding[];
}

export async function insertLeagueStandings({
  db,
  standings,
}: InsertLeagueStandingsProps): Promise<void> {
  await db.insert(leagueStandings).values(standings);
}

export async function hasCompetitionMatches({
  db,
  competitionId,
}: CompetitionProps): Promise<boolean> {
  const rows = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.competitionId, competitionId))
    .limit(1);

  return rows.length > 0;
}

interface InsertMatchesProps {
  db: Transaction;
  newMatches: NewMatch[];
}

export async function insertMatches({ db, newMatches }: InsertMatchesProps): Promise<void> {
  await db.insert(matches).values(newMatches);
}

interface InsertMatchProps {
  db: Transaction;
  match: NewMatch;
}

export async function insertMatch({ db, match }: InsertMatchProps): Promise<string> {
  const [createdMatch] = await db.insert(matches).values(match).returning({ id: matches.id });

  return createdMatch.id;
}

interface ListCupRoundsProps {
  db: Transaction | DbClient;
}

export async function listCupRounds({ db }: ListCupRoundsProps): Promise<CupRound[]> {
  return db.select().from(cupRounds);
}

interface InsertMissingCupRoundsProps {
  db: Transaction | DbClient;
  rounds: NewCupRound[];
}

export async function insertMissingCupRounds({
  db,
  rounds,
}: InsertMissingCupRoundsProps): Promise<void> {
  await db.insert(cupRounds).values(rounds).onConflictDoNothing();
}

export type CompetitionProgressRow = Pick<
  Competition,
  "id" | "seasonId" | "type" | "name" | "cupRules"
> & {
  totalMatches: number;
  scheduledMatches: number; // Matches with a date, started or not
  startedMatches: number; // In progress or finished
  finishedMatches: number;
};

interface ListCompetitionsProgressProps {
  db: Transaction | DbClient;
  seasonIds: string[];
}

export async function listCompetitionsProgress({
  db,
  seasonIds,
}: ListCompetitionsProgressProps): Promise<CompetitionProgressRow[]> {
  return db
    .select({
      id: competitions.id,
      seasonId: competitions.seasonId,
      type: competitions.type,
      name: competitions.name,
      cupRules: competitions.cupRules,
      totalMatches: count(matches.id),
      scheduledMatches: count(matches.date),
      startedMatches: sql<number>`(count(*) filter (where ${matches.status} <> 'pending'))::int`,
      finishedMatches: sql<number>`(count(*) filter (where ${matches.status} = 'finished'))::int`,
    })
    .from(competitions)
    .leftJoin(matches, eq(matches.competitionId, competitions.id))
    .where(inArray(competitions.seasonId, seasonIds))
    .groupBy(competitions.id)
    .orderBy(asc(competitions.name), asc(competitions.id));
}
