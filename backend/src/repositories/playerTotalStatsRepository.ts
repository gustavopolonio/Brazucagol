import { and, asc, desc, eq, exists, isNull, min, sql, type SQLWrapper } from "drizzle-orm";
import {
  clubMembers,
  clubs,
  competitions,
  matches,
  playerRoundStats,
  players,
  playerTotalStats,
  type Club,
  type Player,
  type PlayerTotalStat,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

export type PlayerTotalStatsRow = Pick<
  PlayerTotalStat,
  "playerId" | "autoGoal" | "penaltyGoal" | "freeKickGoal" | "trailGoal"
>;

type DbClient = (typeof import("@/lib/drizzle"))["db"];

interface GetPlayerTotalStatsProps {
  db: Transaction;
  playerId: string;
}

export async function getPlayerTotalStats({
  db,
  playerId,
}: GetPlayerTotalStatsProps): Promise<PlayerTotalStatsRow | null> {
  const rows = await db
    .select({
      playerId: playerTotalStats.playerId,
      autoGoal: playerTotalStats.autoGoal,
      penaltyGoal: playerTotalStats.penaltyGoal,
      freeKickGoal: playerTotalStats.freeKickGoal,
      trailGoal: playerTotalStats.trailGoal,
    })
    .from(playerTotalStats)
    .where(eq(playerTotalStats.playerId, playerId))
    .limit(1);

  return rows[0] ?? null;
}

export type AllTimeTopScorerRow = {
  player: Pick<Player, "id" | "name" | "level">;
  club: Pick<Club, "id" | "name" | "logoUrl"> | null;
  totalGoals: number;
};

interface ListAllTimeTopScorersProps {
  db: Transaction | DbClient;
  limit: number;
}

const ALL_TIME_GOALS = sql<number>`(${playerTotalStats.autoGoal} + ${playerTotalStats.penaltyGoal} + ${playerTotalStats.freeKickGoal} + ${playerTotalStats.trailGoal})`;
// Shared by the ranking and by the position of one player, so both always agree.
const ALL_TIME_RANKING_ORDER = [desc(ALL_TIME_GOALS), asc(players.name)];

export async function listAllTimeTopScorers({
  db,
  limit,
}: ListAllTimeTopScorersProps): Promise<AllTimeTopScorerRow[]> {
  return db
    .select({
      player: { id: players.id, name: players.name, level: players.level },
      club: { id: clubs.id, name: clubs.name, logoUrl: clubs.logoUrl },
      totalGoals: ALL_TIME_GOALS,
    })
    .from(playerTotalStats)
    .innerJoin(players, eq(playerTotalStats.playerId, players.id))
    .leftJoin(clubMembers, and(eq(clubMembers.playerId, players.id), isNull(clubMembers.leftAt)))
    .leftJoin(clubs, and(eq(clubMembers.clubId, clubs.id), isNull(clubs.deletedAt)))
    .where(isNull(players.deletedAt))
    .orderBy(...ALL_TIME_RANKING_ORDER)
    .limit(limit);
}

export type PlayerGoalsRow = {
  totalGoals: number;
  seasonGoals: number;
};

interface GetPlayerGoalsProps {
  db: Transaction | DbClient;
  playerId: string;
  seasonId: string | null;
}

// Player total stats only include finished matches, so the goals of the match in progress are added.
export async function getPlayerGoals({
  db,
  playerId,
  seasonId,
}: GetPlayerGoalsProps): Promise<PlayerGoalsRow> {
  const finishedMatchesGoals = sql`${playerTotalStats.autoGoal} + ${playerTotalStats.penaltyGoal} + ${playerTotalStats.freeKickGoal} + ${playerTotalStats.trailGoal}`;
  const matchGoals = sql`${playerRoundStats.autoGoal} + ${playerRoundStats.penaltyGoal} + ${playerRoundStats.freeKickGoal} + ${playerRoundStats.trailGoal}`;

  const rows = await db
    .select({
      totalGoals: sql<number>`(${finishedMatchesGoals} + coalesce(sum(${matchGoals}) filter (where ${matches.status} = 'in_progress'), 0))::int`,
      seasonGoals: sql<number>`coalesce(sum(${matchGoals}) filter (where ${competitions.seasonId} = ${seasonId}), 0)::int`,
    })
    .from(playerTotalStats)
    .leftJoin(playerRoundStats, eq(playerRoundStats.playerId, playerTotalStats.playerId))
    .leftJoin(matches, eq(playerRoundStats.matchId, matches.id))
    .leftJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(playerTotalStats.playerId, playerId))
    .groupBy(playerTotalStats.id);

  return rows[0] ?? { totalGoals: 0, seasonGoals: 0 };
}

interface GetPlayerAllTimeRankingPositionProps {
  db: Transaction | DbClient;
  playerId: string;
}

// The position in listAllTimeTopScorers without a limit. Null when the player is not in it.
export async function getPlayerAllTimeRankingPosition({
  db,
  playerId,
}: GetPlayerAllTimeRankingPositionProps): Promise<number | null> {
  const ranking = db
    .select({
      playerId: players.id,
      position:
        sql<number>`(row_number() over (order by ${sql.join(ALL_TIME_RANKING_ORDER, sql`, `)}))::int`.as(
          "position"
        ),
    })
    .from(playerTotalStats)
    .innerJoin(players, eq(playerTotalStats.playerId, players.id))
    .where(isNull(players.deletedAt))
    .as("ranking");

  const rows = await db
    .select({ position: ranking.position })
    .from(ranking)
    .where(eq(ranking.playerId, playerId));

  return rows[0]?.position ?? null;
}

export type PlayerProfileStatsRow = Pick<
  PlayerTotalStat,
  | "autoGoal"
  | "penaltyGoal"
  | "penaltyAttempts"
  | "freeKickGoal"
  | "freeKickAttempts"
  | "trailGoal"
  | "trailAttempts"
> & {
  seasonGoals: number;
  // Null when no match is in progress.
  roundGoals: number | null;
  // Start of the first match in which the player tried a goal.
  firstMatchAt: Date | null;
};

interface GetPlayerProfileStatsProps {
  db: Transaction | DbClient;
  playerId: string;
  seasonId: string | null;
}

// Like getPlayerGoals, the goals and the attempts of the match in progress are added to the totals.
export async function getPlayerProfileStats({
  db,
  playerId,
  seasonId,
}: GetPlayerProfileStatsProps): Promise<PlayerProfileStatsRow | null> {
  const matchGoals = sql`${playerRoundStats.autoGoal} + ${playerRoundStats.penaltyGoal} + ${playerRoundStats.freeKickGoal} + ${playerRoundStats.trailGoal}`;
  const sumInProgress = (value: SQLWrapper) =>
    sql`coalesce(sum(${value}) filter (where ${matches.status} = 'in_progress'), 0)`;
  const sumWithMatchInProgress = (
    columnName: Exclude<keyof PlayerProfileStatsRow, "seasonGoals" | "roundGoals" | "firstMatchAt">
  ) =>
    sql<number>`(${playerTotalStats[columnName]} + ${sumInProgress(playerRoundStats[columnName])})::int`;
  const matchesInProgress = db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.status, "in_progress"));

  const rows = await db
    .select({
      autoGoal: sumWithMatchInProgress("autoGoal"),
      penaltyGoal: sumWithMatchInProgress("penaltyGoal"),
      penaltyAttempts: sumWithMatchInProgress("penaltyAttempts"),
      freeKickGoal: sumWithMatchInProgress("freeKickGoal"),
      freeKickAttempts: sumWithMatchInProgress("freeKickAttempts"),
      trailGoal: sumWithMatchInProgress("trailGoal"),
      trailAttempts: sumWithMatchInProgress("trailAttempts"),
      seasonGoals: sql<number>`coalesce(sum(${matchGoals}) filter (where ${competitions.seasonId} = ${seasonId}), 0)::int`,
      roundGoals: sql<
        number | null
      >`case when ${exists(matchesInProgress)} then ${sumInProgress(matchGoals)}::int end`,
      firstMatchAt: min(matches.date),
    })
    .from(playerTotalStats)
    .leftJoin(playerRoundStats, eq(playerRoundStats.playerId, playerTotalStats.playerId))
    .leftJoin(matches, eq(playerRoundStats.matchId, matches.id))
    .leftJoin(competitions, eq(matches.competitionId, competitions.id))
    .where(eq(playerTotalStats.playerId, playerId))
    .groupBy(playerTotalStats.id);

  return rows[0] ?? null;
}
