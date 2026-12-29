import { and, asc, desc, eq, gt, gte, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  clubs,
  competitions,
  cupRounds,
  matches,
  seasons,
  type Club,
  type Competition,
  type CupRound,
  type Match,
  type Season,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { ROUND_TIME_ZONE } from "@/utils";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type MatchRow = Pick<
  Match,
  "id" | "status" | "homeGoals" | "awayGoals" | "clubHomeId" | "clubAwayId"
>;

export type LockedRoundMatch = MatchRow;

export type ScoringMatchRow = MatchRow & Pick<Match, "type" | "competitionId">;

export type MatchCompetitionContext = {
  matchId: string;
  matchType: Match["type"];
  competitionId: string | null;
  leagueRound: number | null;
  cupRoundId: string | null;
  seasonId: string | null;
};

export type InProgressLeagueRound = {
  competitionId: string;
  leagueRound: number;
};

export type InProgressCupRound = {
  competitionId: string;
  cupRoundId: string;
};

export type RoundSeasonContext = {
  seasonId: string;
  matchType: Match["type"];
  competitionId: string;
  leagueRound: number | null;
  cupRoundId: string | null;
};

interface GetEarliestPendingRoundDateProps {
  db: Transaction | DbClient;
  now: Date;
}

export async function getEarliestPendingRoundDate({
  db,
  now,
}: GetEarliestPendingRoundDateProps): Promise<Date | null> {
  const result = await db.execute(sql`
    select min(${matches.date}) as "roundDate"
    from ${matches}
    where ${matches.status} = 'pending'
      and ${matches.date} <= ${now}
  `);

  const row = result.rows[0] as { roundDate: Date | string | null } | undefined;
  if (!row?.roundDate) {
    return null;
  }
  return new Date(row.roundDate);
}

interface GetEarliestInProgressRoundDateProps {
  db: Transaction | DbClient;
  now: Date;
}

export async function getEarliestInProgressRoundDate({
  db,
  now,
}: GetEarliestInProgressRoundDateProps): Promise<Date | null> {
  const result = await db.execute(sql`
    select min(${matches.date}) as "roundDate"
    from ${matches}
    where ${matches.status} = 'in_progress'
      and ${matches.date} + interval '24 hours' <= ${now}
  `);

  const row = result.rows[0] as { roundDate: Date | string | null } | undefined;
  if (!row?.roundDate) {
    return null;
  }
  return new Date(row.roundDate);
}

interface ListFinishedRoundDatesProps {
  db: Transaction | DbClient;
  finishedSince: Date;
}

export async function listFinishedRoundDates({
  db,
  finishedSince,
}: ListFinishedRoundDatesProps): Promise<Date[]> {
  const rows = await db
    .selectDistinct({ roundDate: matches.date })
    .from(matches)
    .where(
      and(
        eq(matches.status, "finished"),
        // A round lasts 24 hours from its date.
        gte(sql`${matches.date} + interval '24 hours'`, finishedSince)
      )
    )
    .orderBy(asc(matches.date));

  return rows.map((row) => row.roundDate);
}

interface CountFinishedRoundDaysSinceProps {
  db: Transaction | DbClient;
  sinceDate: Date;
}

// Counts the distinct days whose round started after sinceDate and is already finished.
// Days without rounds (season pauses, off-season) have no matches, so they never count.
export async function countFinishedRoundDaysSince({
  db,
  sinceDate,
}: CountFinishedRoundDaysSinceProps): Promise<number> {
  const rows = await db
    .select({
      count: sql<number>`count(distinct (${matches.date} at time zone ${ROUND_TIME_ZONE})::date)::int`,
    })
    .from(matches)
    .where(and(eq(matches.status, "finished"), gt(matches.date, sinceDate)));

  return rows[0]?.count ?? 0;
}

interface LockMatchesByDateProps {
  db: Transaction;
  roundDate: Date;
}

export async function lockMatchesByDate({
  db,
  roundDate,
}: LockMatchesByDateProps): Promise<LockedRoundMatch[]> {
  // Lock every match of the round so multiple workers cannot split the round.
  // Ordered by id, like every other multi-match lock, so concurrent transactions cannot deadlock.
  const result = await db.execute(sql`
    select
      ${matches.id} as "id",
      ${matches.status} as "status",
      ${matches.homeGoals} as "homeGoals",
      ${matches.awayGoals} as "awayGoals",
      ${matches.clubHomeId} as "clubHomeId",
      ${matches.clubAwayId} as "clubAwayId"
    from ${matches}
    where ${matches.date} = ${roundDate}
    order by ${matches.id}
    for update
  `);

  return result.rows as LockedRoundMatch[];
}

interface MarkRoundInProgressProps {
  db: Transaction;
  roundDate: Date;
}

export async function markRoundInProgress({
  db,
  roundDate,
}: MarkRoundInProgressProps): Promise<void> {
  // Update the entire round in one statement to keep the transition atomic.
  await db.update(matches).set({ status: "in_progress" }).where(eq(matches.date, roundDate));
}

interface MarkRoundFinishedProps {
  db: Transaction;
  roundDate: Date;
}

export async function markRoundFinished({ db, roundDate }: MarkRoundFinishedProps): Promise<void> {
  await db
    .update(matches)
    .set({
      status: "finished",
    })
    .where(eq(matches.date, roundDate));
}

interface GetMatchByIdProps {
  db: Transaction | DbClient;
  matchId: string;
}

export async function getMatchById({ db, matchId }: GetMatchByIdProps): Promise<MatchRow | null> {
  const matchRows = await db
    .select({
      id: matches.id,
      status: matches.status,
      homeGoals: matches.homeGoals,
      awayGoals: matches.awayGoals,
      clubHomeId: matches.clubHomeId,
      clubAwayId: matches.clubAwayId,
    })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  return matchRows[0] ?? null;
}

interface GetMatchByIdForUpdateProps {
  db: Transaction;
  matchId: string;
}

export async function getMatchByIdForUpdate({
  db,
  matchId,
}: GetMatchByIdForUpdateProps): Promise<ScoringMatchRow | null> {
  const result = await db.execute(sql`
    select
      ${matches.id} as "id",
      ${matches.status} as "status",
      ${matches.homeGoals} as "homeGoals",
      ${matches.awayGoals} as "awayGoals",
      ${matches.clubHomeId} as "clubHomeId",
      ${matches.clubAwayId} as "clubAwayId",
      ${matches.type} as "type",
      ${matches.competitionId} as "competitionId"
    from ${matches}
    where ${matches.id} = ${matchId}
    for update
  `);

  return (result.rows[0] as ScoringMatchRow | undefined) ?? null;
}

interface GetInProgressMatchByClubIdForUpdateProps {
  db: Transaction;
  clubId: string;
}

export async function getInProgressMatchByClubIdForUpdate({
  db,
  clubId,
}: GetInProgressMatchByClubIdForUpdateProps): Promise<ScoringMatchRow | null> {
  const result = await db.execute(sql`
    select
      ${matches.id} as "id",
      ${matches.status} as "status",
      ${matches.homeGoals} as "homeGoals",
      ${matches.awayGoals} as "awayGoals",
      ${matches.clubHomeId} as "clubHomeId",
      ${matches.clubAwayId} as "clubAwayId",
      ${matches.type} as "type",
      ${matches.competitionId} as "competitionId"
    from ${matches}
    where ${matches.status} = 'in_progress'
      and (${matches.clubHomeId} = ${clubId} or ${matches.clubAwayId} = ${clubId})
    limit 1
    for update
  `);

  return (result.rows[0] as ScoringMatchRow | undefined) ?? null;
}

type ScoringSide = "home" | "away";

interface IncrementMatchGoalsProps {
  db: Transaction;
  matchId: string;
  scoringSide: ScoringSide;
}

export async function incrementMatchGoals({
  db,
  matchId,
  scoringSide,
}: IncrementMatchGoalsProps): Promise<MatchRow> {
  const updateValues =
    scoringSide === "home"
      ? { homeGoals: sql`${matches.homeGoals} + 1` }
      : { awayGoals: sql`${matches.awayGoals} + 1` };

  const rows = await db.update(matches).set(updateValues).where(eq(matches.id, matchId)).returning({
    id: matches.id,
    status: matches.status,
    homeGoals: matches.homeGoals,
    awayGoals: matches.awayGoals,
    clubHomeId: matches.clubHomeId,
    clubAwayId: matches.clubAwayId,
  });

  return rows[0];
}

interface GetMatchCompetitionContextByIdProps {
  db: Transaction | DbClient;
  matchId: string;
}

export async function getMatchCompetitionContextById({
  db,
  matchId,
}: GetMatchCompetitionContextByIdProps): Promise<MatchCompetitionContext | null> {
  const matchRows = await db
    .select({
      matchId: matches.id,
      matchType: matches.type,
      competitionId: matches.competitionId,
      leagueRound: matches.leagueRound,
      cupRoundId: matches.cupRoundId,
      seasonId: competitions.seasonId,
    })
    .from(matches)
    .leftJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(matches.id, matchId))
    .limit(1);

  return matchRows[0] ?? null;
}

interface GetInProgressLeagueRoundProps {
  db: Transaction | DbClient;
}

export async function getInProgressLeagueRound({
  db,
}: GetInProgressLeagueRoundProps): Promise<InProgressLeagueRound | null> {
  const leagueRoundRows = await db
    .select({
      competitionId: matches.competitionId,
      leagueRound: matches.leagueRound,
    })
    .from(matches)
    .where(
      and(
        eq(matches.status, "in_progress"),
        eq(matches.type, "league"),
        isNotNull(matches.competitionId),
        isNotNull(matches.leagueRound)
      )
    )
    .groupBy(matches.competitionId, matches.leagueRound)
    .limit(1);

  return leagueRoundRows[0] ?? null;
}

interface GetInProgressCupRoundProps {
  db: Transaction | DbClient;
}

export async function getInProgressCupRound({
  db,
}: GetInProgressCupRoundProps): Promise<InProgressCupRound | null> {
  const cupRoundRows = await db
    .select({
      competitionId: matches.competitionId,
      cupRoundId: matches.cupRoundId,
    })
    .from(matches)
    .where(
      and(
        eq(matches.status, "in_progress"),
        eq(matches.type, "cup"),
        isNotNull(matches.competitionId),
        isNotNull(matches.cupRoundId)
      )
    )
    .groupBy(matches.competitionId, matches.cupRoundId)
    .limit(1);

  return cupRoundRows[0] ?? null;
}

interface GetInProgressSeasonIdProps {
  db: Transaction | DbClient;
}

export async function getInProgressSeasonId({
  db,
}: GetInProgressSeasonIdProps): Promise<string | null> {
  const seasonRows = await db
    .select({ seasonId: competitions.seasonId })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(matches.status, "in_progress"))
    .orderBy(desc(matches.date))
    .limit(1);

  return seasonRows[0]?.seasonId ?? null;
}

interface GetRoundSeasonContextsByDateProps {
  db: Transaction | DbClient;
  roundDate: Date;
}

export async function getRoundSeasonContextsByDate({
  db,
  roundDate,
}: GetRoundSeasonContextsByDateProps): Promise<RoundSeasonContext[]> {
  const leagueRounds = await db
    .select({
      seasonId: competitions.seasonId,
      competitionId: matches.competitionId,
      leagueRound: matches.leagueRound,
    })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(
      and(
        eq(matches.date, roundDate),
        eq(matches.type, "league"),
        isNotNull(matches.competitionId),
        isNotNull(matches.leagueRound)
      )
    )
    .groupBy(competitions.seasonId, matches.competitionId, matches.leagueRound);

  const cupRounds = await db
    .select({
      seasonId: competitions.seasonId,
      competitionId: matches.competitionId,
      cupRoundId: matches.cupRoundId,
    })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(
      and(
        eq(matches.date, roundDate),
        eq(matches.type, "cup"),
        isNotNull(matches.competitionId),
        isNotNull(matches.cupRoundId)
      )
    )
    .groupBy(competitions.seasonId, matches.competitionId, matches.cupRoundId);

  return [
    ...leagueRounds.map((row) => ({
      seasonId: row.seasonId,
      matchType: "league" as const,
      competitionId: row.competitionId,
      leagueRound: row.leagueRound,
      cupRoundId: null,
    })),
    ...cupRounds.map((row) => ({
      seasonId: row.seasonId,
      matchType: "cup" as const,
      competitionId: row.competitionId,
      leagueRound: null,
      cupRoundId: row.cupRoundId,
    })),
  ];
}

type MatchClub = Pick<Club, "id" | "name" | "logoUrl" | "primaryColor" | "secondaryColor">;

export type ClubCurrentMatchRow = Pick<
  Match,
  "id" | "type" | "status" | "date" | "homeGoals" | "awayGoals" | "leagueRound"
> & {
  seasonId: Competition["seasonId"] | null;
  competition: Pick<Competition, "id" | "name" | "type"> | null;
  cupRound: Pick<CupRound, "name" | "slug"> | null;
  homeClub: MatchClub | null;
  awayClub: MatchClub | null;
};

interface GetCurrentMatchByClubIdProps {
  db: Transaction | DbClient;
  clubId: string;
}

// The earliest match that is not finished: the one in progress or, if there is none, the next one.
export async function getCurrentMatchByClubId({
  db,
  clubId,
}: GetCurrentMatchByClubIdProps): Promise<ClubCurrentMatchRow | null> {
  const homeClubs = alias(clubs, "home_clubs");
  const awayClubs = alias(clubs, "away_clubs");

  const rows = await db
    .select({
      id: matches.id,
      type: matches.type,
      status: matches.status,
      date: matches.date,
      homeGoals: matches.homeGoals,
      awayGoals: matches.awayGoals,
      leagueRound: matches.leagueRound,
      seasonId: competitions.seasonId,
      competition: { id: competitions.id, name: competitions.name, type: competitions.type },
      cupRound: { name: cupRounds.name, slug: cupRounds.slug },
      homeClub: {
        id: homeClubs.id,
        name: homeClubs.name,
        logoUrl: homeClubs.logoUrl,
        primaryColor: homeClubs.primaryColor,
        secondaryColor: homeClubs.secondaryColor,
      },
      awayClub: {
        id: awayClubs.id,
        name: awayClubs.name,
        logoUrl: awayClubs.logoUrl,
        primaryColor: awayClubs.primaryColor,
        secondaryColor: awayClubs.secondaryColor,
      },
    })
    .from(matches)
    .leftJoin(competitions, eq(matches.competitionId, competitions.id))
    .leftJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .leftJoin(homeClubs, eq(matches.clubHomeId, homeClubs.id))
    .leftJoin(awayClubs, eq(matches.clubAwayId, awayClubs.id))
    .where(
      and(
        ne(matches.status, "finished"),
        isNotNull(matches.date),
        or(eq(matches.clubHomeId, clubId), eq(matches.clubAwayId, clubId))
      )
    )
    .orderBy(asc(matches.date))
    .limit(1);

  return rows[0] ?? null;
}

export type CurrentRoundCompetitionRow = Pick<Match, "date" | "status" | "leagueRound"> & {
  season: Pick<Season, "id" | "name">;
  competition: Pick<Competition, "id" | "name" | "type">;
  cupRound: Pick<CupRound, "name" | "slug"> | null;
};

interface ListCurrentRoundCompetitionsProps {
  db: Transaction | DbClient;
}

// Competitions of the round in progress or, if there is none, of the next round.
export async function listCurrentRoundCompetitions({
  db,
}: ListCurrentRoundCompetitionsProps): Promise<CurrentRoundCompetitionRow[]> {
  const currentRoundDate = db
    .select({ date: sql`min(${matches.date})` })
    .from(matches)
    .where(and(ne(matches.status, "finished"), isNotNull(matches.competitionId)));

  return db
    .selectDistinct({
      date: matches.date,
      status: matches.status,
      leagueRound: matches.leagueRound,
      season: { id: seasons.id, name: seasons.name },
      competition: { id: competitions.id, name: competitions.name, type: competitions.type },
      cupRound: { name: cupRounds.name, slug: cupRounds.slug },
    })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .innerJoin(seasons, eq(competitions.seasonId, seasons.id))
    .leftJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .where(eq(matches.date, currentRoundDate))
    .orderBy(asc(competitions.name));
}

interface GetSeasonRoundNumberProps {
  db: Transaction | DbClient;
  seasonId: string;
  roundDate: Date;
}

// League and cup rounds share the calendar: each date with matches is one round of the season.
export async function getSeasonRoundNumber({
  db,
  seasonId,
  roundDate,
}: GetSeasonRoundNumberProps): Promise<number> {
  const [result] = await db
    .select({ roundNumber: sql<number>`count(distinct ${matches.date})::int` })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(and(eq(competitions.seasonId, seasonId), lte(matches.date, roundDate)));

  return result.roundNumber;
}
