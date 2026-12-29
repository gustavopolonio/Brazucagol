import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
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

export async function listAllTimeTopScorers({
  db,
  limit,
}: ListAllTimeTopScorersProps): Promise<AllTimeTopScorerRow[]> {
  const totalGoals = sql<number>`(${playerTotalStats.autoGoal} + ${playerTotalStats.penaltyGoal} + ${playerTotalStats.freeKickGoal} + ${playerTotalStats.trailGoal})`;

  return db
    .select({
      player: { id: players.id, name: players.name, level: players.level },
      club: { id: clubs.id, name: clubs.name, logoUrl: clubs.logoUrl },
      totalGoals,
    })
    .from(playerTotalStats)
    .innerJoin(players, eq(playerTotalStats.playerId, players.id))
    .leftJoin(clubMembers, and(eq(clubMembers.playerId, players.id), isNull(clubMembers.leftAt)))
    .leftJoin(clubs, and(eq(clubMembers.clubId, clubs.id), isNull(clubs.deletedAt)))
    .where(isNull(players.deletedAt))
    .orderBy(desc(totalGoals), asc(players.name))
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
