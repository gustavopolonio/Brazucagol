import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  lte,
  lt,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  competitions,
  cupRounds,
  matches,
  seasons,
  type Competition,
  type CupRound,
  type Match,
  type NewSeason,
  type Season,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type SeasonIdRow = Pick<Season, "id">;
export type SeasonStartsAtRow = Pick<Season, "startsAt">;
export type SeasonSummaryRow = Pick<Season, "id" | "name" | "startsAt" | "endsAt">;
export type SeasonCompetitionRow = Pick<Competition, "id" | "type" | "name" | "cupRules">;
export type SeasonMatchDateRow = Pick<Match, "date">;
export type SeasonLeagueRoundRow = Pick<Match, "competitionId" | "leagueRound">;
export type SeasonCupRoundRow = Pick<Match, "competitionId" | "cupRoundId"> & {
  stage: CupRound["stage"];
};

interface GetSeasonByIdProps {
  db: Transaction | DbClient;
  seasonId: string;
}

export async function getSeasonById({
  db,
  seasonId,
}: GetSeasonByIdProps): Promise<SeasonIdRow | null> {
  const rows = await db.select({ id: seasons.id }).from(seasons).where(eq(seasons.id, seasonId));

  return rows[0] ?? null;
}

const SEASON_SUMMARY_COLUMNS = {
  id: seasons.id,
  name: seasons.name,
  startsAt: seasons.startsAt,
  endsAt: seasons.endsAt,
};

interface ListSeasonsProps {
  db: Transaction | DbClient;
  limit: number;
  offset: number;
}

// Newest first. Seasons that were not scheduled yet have no startsAt and come before the others.
export async function listSeasons({
  db,
  limit,
  offset,
}: ListSeasonsProps): Promise<SeasonSummaryRow[]> {
  return db
    .select(SEASON_SUMMARY_COLUMNS)
    .from(seasons)
    .orderBy(desc(seasons.startsAt), desc(seasons.createdAt), asc(seasons.id))
    .limit(limit)
    .offset(offset);
}

export type SeasonAdminRow = Season & { nextSeasonId: Season["id"] | null };

// Same order as listSeasons.
export async function listSeasonsForAdmin({
  db,
  limit,
  offset,
}: ListSeasonsProps): Promise<SeasonAdminRow[]> {
  const nextSeasons = alias(seasons, "next_seasons");

  return db
    .select({ ...getTableColumns(seasons), nextSeasonId: nextSeasons.id })
    .from(seasons)
    .leftJoin(nextSeasons, eq(nextSeasons.previousSeasonId, seasons.id))
    .orderBy(desc(seasons.startsAt), desc(seasons.createdAt), asc(seasons.id))
    .limit(limit)
    .offset(offset);
}

interface CountSeasonsProps {
  db: Transaction | DbClient;
}

export async function countSeasons({ db }: CountSeasonsProps): Promise<number> {
  const [result] = await db.select({ total: count() }).from(seasons);

  return result.total;
}

interface GetCurrentSeasonProps {
  db: Transaction | DbClient;
  now: Date;
}

// The season being played. Between two seasons it is the next one or, if it was not created yet,
// the one that just ended.
export async function getCurrentSeason({
  db,
  now,
}: GetCurrentSeasonProps): Promise<SeasonSummaryRow | null> {
  const rows = await db
    .select(SEASON_SUMMARY_COLUMNS)
    .from(seasons)
    .where(isNotNull(seasons.startsAt))
    .orderBy(
      sql`case
        when ${seasons.startsAt} > ${now} then 1
        when ${seasons.endsAt} <= ${now} then 2
        else 0
      end`,
      sql`abs(extract(epoch from ${seasons.startsAt} - ${now}::timestamptz))`
    )
    .limit(1);

  return rows[0] ?? null;
}

interface ListEndedSeasonsWithAllMatchesFinishedProps {
  db: Transaction | DbClient;
  now: Date;
}

// The last round finishes at the same moment the season ends, so endsAt alone is not enough: the
// round may still be in progress. A season without matches is returned.
export async function listEndedSeasonsWithAllMatchesFinished({
  db,
  now,
}: ListEndedSeasonsWithAllMatchesFinishedProps): Promise<SeasonIdRow[]> {
  const unfinishedSeasonMatches = db
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(and(eq(competitions.seasonId, seasons.id), ne(matches.status, "finished")));

  return db
    .select({
      id: seasons.id,
    })
    .from(seasons)
    .where(
      and(isNotNull(seasons.endsAt), lte(seasons.endsAt, now), notExists(unfinishedSeasonMatches))
    )
    .orderBy(asc(seasons.endsAt));
}

interface ListSeasonsPendingRolloverProps {
  db: Transaction | DbClient;
  now: Date;
}

// Ended seasons without a next one. A season is left out when a later season exists, even if it was
// not created by the rollover.
export async function listSeasonsPendingRollover({
  db,
  now,
}: ListSeasonsPendingRolloverProps): Promise<SeasonIdRow[]> {
  const otherSeasons = alias(seasons, "other_seasons");
  const nextOrLaterSeasons = db
    .select({ id: otherSeasons.id })
    .from(otherSeasons)
    .where(
      or(eq(otherSeasons.previousSeasonId, seasons.id), gt(otherSeasons.startsAt, seasons.startsAt))
    );
  const seasonMatches = db
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(competitions.seasonId, seasons.id));

  return db
    .select({ id: seasons.id })
    .from(seasons)
    .where(and(lte(seasons.endsAt, now), exists(seasonMatches), notExists(nextOrLaterSeasons)));
}

interface LockSeasonsCalendarProps {
  db: Transaction;
}

// Creating a season and choosing its dates depend on the other seasons, so these transactions run one
// after the other. It must be their first lock, before any season row, to avoid deadlocks.
export async function lockSeasonsCalendar({ db }: LockSeasonsCalendarProps): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext('seasons_calendar'))`);
}

interface GetSeasonByNameProps {
  db: Transaction | DbClient;
  seasonName: string;
}

export async function getSeasonByName({
  db,
  seasonName,
}: GetSeasonByNameProps): Promise<SeasonIdRow | null> {
  const rows = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.name, seasonName))
    .limit(1);

  return rows[0] ?? null;
}

interface GetLatestScheduledSeasonProps {
  db: Transaction | DbClient;
  exceptSeasonId: string;
}

export async function getLatestScheduledSeason({
  db,
  exceptSeasonId,
}: GetLatestScheduledSeasonProps): Promise<SeasonSummaryRow | null> {
  const rows = await db
    .select(SEASON_SUMMARY_COLUMNS)
    .from(seasons)
    .where(and(isNotNull(seasons.startsAt), ne(seasons.id, exceptSeasonId)))
    .orderBy(desc(seasons.startsAt))
    .limit(1);

  return rows[0] ?? null;
}

interface GetOverlappingSeasonProps {
  db: Transaction | DbClient;
  exceptSeasonId: string;
  startsAt: Date;
  endsAt: Date;
}

export async function getOverlappingSeason({
  db,
  exceptSeasonId,
  startsAt,
  endsAt,
}: GetOverlappingSeasonProps): Promise<SeasonSummaryRow | null> {
  const rows = await db
    .select(SEASON_SUMMARY_COLUMNS)
    .from(seasons)
    .where(
      and(
        ne(seasons.id, exceptSeasonId),
        lt(seasons.startsAt, endsAt),
        gt(seasons.endsAt, startsAt)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

interface GetSeasonForUpdateProps {
  db: Transaction;
  seasonId: string;
}

export async function getSeasonForUpdate({
  db,
  seasonId,
}: GetSeasonForUpdateProps): Promise<Season | null> {
  const rows = await db.select().from(seasons).where(eq(seasons.id, seasonId)).for("update");

  return rows[0] ?? null;
}

interface GetSeasonByPreviousSeasonIdProps {
  db: Transaction | DbClient;
  previousSeasonId: string;
}

export async function getSeasonByPreviousSeasonId({
  db,
  previousSeasonId,
}: GetSeasonByPreviousSeasonIdProps): Promise<SeasonIdRow | null> {
  const rows = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.previousSeasonId, previousSeasonId));

  return rows[0] ?? null;
}

interface GetSeasonByNameOrStartedAfterProps {
  db: Transaction | DbClient;
  seasonName: string;
  startedAfter: Date | null;
}

export async function getSeasonByNameOrStartedAfter({
  db,
  seasonName,
  startedAfter,
}: GetSeasonByNameOrStartedAfterProps): Promise<SeasonIdRow | null> {
  const rows = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(
      or(
        eq(seasons.name, seasonName),
        startedAfter ? gt(seasons.startsAt, startedAfter) : undefined
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

interface InsertSeasonProps {
  db: Transaction | DbClient;
  season: NewSeason;
}

export async function insertSeason({ db, season }: InsertSeasonProps): Promise<Season> {
  const [createdSeason] = await db.insert(seasons).values(season).returning();

  return createdSeason;
}

interface DeleteSeasonProps {
  db: Transaction;
  seasonId: string;
}

// Deletes its competitions, pauses, records and division movements too.
export async function deleteSeason({ db, seasonId }: DeleteSeasonProps): Promise<void> {
  await db.delete(seasons).where(eq(seasons.id, seasonId));
}

interface GetSeasonMatchesProgressProps {
  db: Transaction | DbClient;
  seasonId: string;
}

type SeasonMatchesProgress = {
  totalMatches: number;
  unfinishedMatches: number;
  totalGoals: number;
};

export async function getSeasonMatchesProgress({
  db,
  seasonId,
}: GetSeasonMatchesProgressProps): Promise<SeasonMatchesProgress> {
  const [progress] = await db
    .select({
      totalMatches: sql<number>`count(*)::int`,
      unfinishedMatches: sql<number>`(count(*) filter (where ${matches.status} <> 'finished'))::int`,
      totalGoals: sql<number>`coalesce(sum(${matches.homeGoals} + ${matches.awayGoals}), 0)::int`,
    })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(competitions.seasonId, seasonId));

  return progress;
}

interface GetLatestStartedSeasonProps {
  db: Transaction | DbClient;
  currentDate: Date;
}

// The season being played or, between two seasons, the one that just ended.
export async function getLatestStartedSeason({
  db,
  currentDate,
}: GetLatestStartedSeasonProps): Promise<SeasonIdRow | null> {
  const rows = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(lte(seasons.startsAt, currentDate))
    .orderBy(desc(seasons.startsAt))
    .limit(1);

  return rows[0] ?? null;
}

interface GetSeasonStartsAtByIdProps {
  db: Transaction | DbClient;
  seasonId: string;
}

export async function getSeasonStartsAtById({
  db,
  seasonId,
}: GetSeasonStartsAtByIdProps): Promise<SeasonStartsAtRow | null> {
  const rows = await db
    .select({ startsAt: seasons.startsAt })
    .from(seasons)
    .where(eq(seasons.id, seasonId));

  return rows[0] ?? null;
}

interface GetSeasonCompetitionsBySeasonIdProps {
  db: Transaction | DbClient;
  seasonId: string;
}

export async function getSeasonCompetitionsBySeasonId({
  db,
  seasonId,
}: GetSeasonCompetitionsBySeasonIdProps): Promise<SeasonCompetitionRow[]> {
  const seasonCompetitions = await db
    .select({
      id: competitions.id,
      type: competitions.type,
      name: competitions.name,
      cupRules: competitions.cupRules,
    })
    .from(competitions)
    .where(eq(competitions.seasonId, seasonId))
    .orderBy(asc(competitions.name));

  return seasonCompetitions;
}

interface GetSeasonIdByCompetitionIdProps {
  db: Transaction | DbClient;
  competitionId: string;
}

export async function getSeasonIdByCompetitionId({
  db,
  competitionId,
}: GetSeasonIdByCompetitionIdProps): Promise<string> {
  const [competition] = await db
    .select({ seasonId: competitions.seasonId })
    .from(competitions)
    .where(eq(competitions.id, competitionId));

  return competition.seasonId;
}

interface GetSeasonMatchesStatsBySeasonIdProps {
  db: Transaction;
  seasonId: string;
}

type SeasonMatchesStats = {
  nonPendingMatches: number;
  totalMatches: number;
};

export async function getSeasonMatchesStatsBySeasonId({
  db,
  seasonId,
}: GetSeasonMatchesStatsBySeasonIdProps): Promise<SeasonMatchesStats | null> {
  const rows = await db
    .select({
      nonPendingMatches: sql<number>`count(*) filter (where ${matches.status} <> 'pending')`.as(
        "non_pending_matches"
      ),
      totalMatches: sql<number>`count(*)`.as("total_matches"),
    })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(competitions.seasonId, seasonId));

  return rows[0] ?? null;
}

interface LockSeasonProps {
  db: Transaction;
  seasonId: string;
}

// Returns the row as it is after waiting for the lock, so callers do not reschedule from a stale date.
export async function lockSeason({
  db,
  seasonId,
}: LockSeasonProps): Promise<SeasonStartsAtRow | null> {
  const rows = await db
    .select({ startsAt: seasons.startsAt })
    .from(seasons)
    .where(eq(seasons.id, seasonId))
    .for("update");

  return rows[0] ?? null;
}

interface LockSeasonPendingMatchesProps {
  db: Transaction;
  seasonId: string;
}

export async function lockSeasonPendingMatches({
  db,
  seasonId,
}: LockSeasonPendingMatchesProps): Promise<void> {
  // Waits for a round start in progress and prevents new ones until the transaction ends.
  await db
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(and(eq(competitions.seasonId, seasonId), eq(matches.status, "pending")))
    .orderBy(asc(matches.id))
    .for("update", { of: matches });
}

interface GetSeasonNonPendingMatchesByDateRangesProps {
  db: Transaction;
  seasonId: string;
  ranges: Array<{ start: Date; end?: Date }>; // No end -> open-ended range
}

export async function getSeasonNonPendingMatchesByDateRanges({
  db,
  seasonId,
  ranges,
}: GetSeasonNonPendingMatchesByDateRangesProps): Promise<SeasonMatchDateRow[]> {
  if (ranges.length === 0) return [];

  const rangeConditions = ranges.map((range) =>
    and(gte(matches.date, range.start), range.end ? lt(matches.date, range.end) : undefined)
  );

  return db
    .select({ date: matches.date })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(
      and(
        eq(competitions.seasonId, seasonId),
        isNotNull(matches.date),
        ne(matches.status, "pending"),
        or(...rangeConditions)
      )
    );
}

interface GetSeasonLeagueRoundsBySeasonIdProps {
  db: Transaction;
  seasonId: string;
}

export async function getSeasonLeagueRoundsBySeasonId({
  db,
  seasonId,
}: GetSeasonLeagueRoundsBySeasonIdProps): Promise<SeasonLeagueRoundRow[]> {
  const rows = await db
    .select({
      competitionId: matches.competitionId,
      leagueRound: matches.leagueRound,
    })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(
      and(
        eq(competitions.seasonId, seasonId),
        eq(matches.type, "league"),
        isNotNull(matches.leagueRound)
      )
    )
    .groupBy(matches.competitionId, matches.leagueRound);

  return rows;
}

interface GetSeasonCupRoundsBySeasonIdProps {
  db: Transaction;
  seasonId: string;
}

export async function getSeasonCupRoundsBySeasonId({
  db,
  seasonId,
}: GetSeasonCupRoundsBySeasonIdProps): Promise<SeasonCupRoundRow[]> {
  const rows = await db
    .select({
      competitionId: matches.competitionId,
      cupRoundId: matches.cupRoundId,
      stage: cupRounds.stage,
    })
    .from(matches)
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .where(
      and(
        eq(competitions.seasonId, seasonId),
        eq(matches.type, "cup"),
        isNotNull(matches.cupRoundId)
      )
    )
    .groupBy(matches.competitionId, matches.cupRoundId, cupRounds.stage);

  return rows;
}

interface UpdateSeasonScheduleDatesProps {
  db: Transaction;
  seasonId: string;
  startsAt: Date;
  endsAt: Date;
}

export async function updateSeasonScheduleDates({
  db,
  seasonId,
  startsAt,
  endsAt,
}: UpdateSeasonScheduleDatesProps): Promise<void> {
  await db.update(seasons).set({ startsAt, endsAt }).where(eq(seasons.id, seasonId));
}

interface ClearSeasonScheduleDatesProps {
  db: Transaction;
  seasonId: string;
}

export async function clearSeasonScheduleDates({
  db,
  seasonId,
}: ClearSeasonScheduleDatesProps): Promise<void> {
  await db.update(seasons).set({ startsAt: null, endsAt: null }).where(eq(seasons.id, seasonId));
  await db
    .update(matches)
    .set({ date: null })
    .where(
      and(
        eq(matches.status, "pending"),
        inArray(
          matches.competitionId,
          db
            .select({ id: competitions.id })
            .from(competitions)
            .where(eq(competitions.seasonId, seasonId))
        )
      )
    );
}

interface UpdateSeasonNextSeasonDelayDaysProps {
  db: Transaction;
  seasonId: string;
  nextSeasonDelayDays: number;
}

export async function updateSeasonNextSeasonDelayDays({
  db,
  seasonId,
  nextSeasonDelayDays,
}: UpdateSeasonNextSeasonDelayDaysProps): Promise<void> {
  await db.update(seasons).set({ nextSeasonDelayDays }).where(eq(seasons.id, seasonId));
}

interface UpdatePendingLeagueMatchesDateProps {
  db: Transaction;
  competitionId: string;
  leagueRound: number;
  date: Date;
}

export async function updatePendingLeagueMatchDate({
  db,
  competitionId,
  leagueRound,
  date,
}: UpdatePendingLeagueMatchesDateProps): Promise<void> {
  await db
    .update(matches)
    .set({ date })
    .where(
      and(
        eq(matches.competitionId, competitionId),
        eq(matches.type, "league"),
        eq(matches.leagueRound, leagueRound),
        eq(matches.status, "pending")
      )
    );
}

interface UpdatePendingCupMatchesDateProps {
  db: Transaction;
  competitionId: string;
  cupRoundId: string;
  date: Date;
}

export async function updatePendingCupMatchDate({
  db,
  competitionId,
  cupRoundId,
  date,
}: UpdatePendingCupMatchesDateProps): Promise<void> {
  await db
    .update(matches)
    .set({ date })
    .where(
      and(
        eq(matches.competitionId, competitionId),
        eq(matches.type, "cup"),
        eq(matches.cupRoundId, cupRoundId),
        eq(matches.status, "pending")
      )
    );
}
