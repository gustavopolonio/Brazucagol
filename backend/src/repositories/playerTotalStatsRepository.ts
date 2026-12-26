import { eq, sql } from "drizzle-orm";
import {
  competitions,
  matches,
  playerRoundStats,
  playerTotalStats,
  type PlayerTotalStat,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type PlayerTotalStatsRow = Pick<
  PlayerTotalStat,
  "playerId" | "autoGoal" | "penaltyGoal" | "freeKickGoal" | "trailGoal"
>;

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
