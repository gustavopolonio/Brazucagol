import { desc, eq, sql } from "drizzle-orm";
import {
  achievements,
  clubMembers,
  itemPurchaseLogs,
  itemUsageLogs,
  matches,
  playerAchievements,
  playerNotifications,
  playerRoundStats,
  players,
  playerTotalStats,
  rewardPayouts,
  seasonRecordHolders,
  seasonRecords,
  type Achievement,
  type NewAchievement,
  type PlayerAchievement,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type PlayerAchievementUnlockRow = Pick<PlayerAchievement, "playerId" | "achievementCode">;
export type PlayerAchievementRow = Pick<Achievement, "code" | "name" | "description" | "iconKey"> &
  Pick<PlayerAchievement, "unlockedAt">;

interface UpsertAchievementsProps {
  db: Transaction | DbClient;
  achievementsToUpsert: NewAchievement[];
}

export async function upsertAchievements({
  db,
  achievementsToUpsert,
}: UpsertAchievementsProps): Promise<void> {
  await db
    .insert(achievements)
    .values(achievementsToUpsert)
    .onConflictDoUpdate({
      target: achievements.code,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        iconKey: sql`excluded.icon_key`,
      },
    });
}

interface InsertMissingPlayerAchievementsProps {
  db: Transaction | DbClient;
  unlocks: PlayerAchievementUnlockRow[];
}

// Returns only the rows created by this call, so concurrent calls never report the same unlock twice.
export async function insertMissingPlayerAchievements({
  db,
  unlocks,
}: InsertMissingPlayerAchievementsProps): Promise<PlayerAchievementUnlockRow[]> {
  if (unlocks.length === 0) return [];

  return db
    .insert(playerAchievements)
    .values(unlocks)
    .onConflictDoNothing({
      target: [playerAchievements.playerId, playerAchievements.achievementCode],
    })
    .returning({
      playerId: playerAchievements.playerId,
      achievementCode: playerAchievements.achievementCode,
    });
}

interface ListPlayerAchievementsProps {
  db: Transaction | DbClient;
  playerId: string;
}

export async function listPlayerAchievements({
  db,
  playerId,
}: ListPlayerAchievementsProps): Promise<PlayerAchievementRow[]> {
  return db
    .select({
      code: achievements.code,
      name: achievements.name,
      description: achievements.description,
      iconKey: achievements.iconKey,
      unlockedAt: playerAchievements.unlockedAt,
    })
    .from(playerAchievements)
    .innerJoin(achievements, eq(playerAchievements.achievementCode, achievements.code))
    .where(eq(playerAchievements.playerId, playerId))
    .orderBy(desc(playerAchievements.unlockedAt), achievements.code);
}

export type PlayerAchievementProgressRow = {
  playerId: string;
  level: number;
  totalGoals: number;
  hasActivatedVip: boolean;
  hasPurchased: boolean;
  clubMembershipsCount: number;
  isPresident: boolean;
  bestHourRank: number | null;
  bestRoundRank: number | null;
  bestSeasonRank: number | null;
  hasHeldSeasonRecord: boolean;
};

interface ListPlayerAchievementProgressProps {
  db: Transaction | DbClient;
  afterPlayerId: string | null;
  limit: number;
  vipUsageReason: string;
  hourRewardReason: string;
  roundRewardReason: string;
  seasonRewardReason: string;
}

// Everything the backfill can still find out about past progress, for one page of players.
// Ranks come from the reward notifications, the only place where past placements are stored.
export async function listPlayerAchievementProgress({
  db,
  afterPlayerId,
  limit,
  vipUsageReason,
  hourRewardReason,
  roundRewardReason,
  seasonRewardReason,
}: ListPlayerAchievementProgressProps): Promise<PlayerAchievementProgressRow[]> {
  const result = await db.execute(sql`
    with player_page as (
      select ${players.id} as player_id, ${players.level} as level
      from ${players}
      where ${players.deletedAt} is null
        and (${afterPlayerId}::uuid is null or ${players.id} > ${afterPlayerId}::uuid)
      order by ${players.id}
      limit ${limit}
    ),
    finished_goals as (
      select
        ${playerTotalStats.playerId} as player_id,
        sum(
          ${playerTotalStats.autoGoal} + ${playerTotalStats.penaltyGoal}
          + ${playerTotalStats.freeKickGoal} + ${playerTotalStats.trailGoal}
        ) as goals
      from ${playerTotalStats}
      where ${playerTotalStats.playerId} in (select player_id from player_page)
      group by ${playerTotalStats.playerId}
    ),
    in_progress_goals as (
      select
        ${playerRoundStats.playerId} as player_id,
        sum(
          ${playerRoundStats.autoGoal} + ${playerRoundStats.penaltyGoal}
          + ${playerRoundStats.freeKickGoal} + ${playerRoundStats.trailGoal}
        ) as goals
      from ${playerRoundStats}
      join ${matches} on ${matches.id} = ${playerRoundStats.matchId}
      where ${matches.status} = 'in_progress'
        and ${playerRoundStats.playerId} in (select player_id from player_page)
      group by ${playerRoundStats.playerId}
    ),
    memberships as (
      select
        ${clubMembers.playerId} as player_id,
        count(*) as memberships_count,
        bool_or(${clubMembers.role} = 'president' and ${clubMembers.leftAt} is null) as is_president
      from ${clubMembers}
      where ${clubMembers.playerId} in (select player_id from player_page)
      group by ${clubMembers.playerId}
    ),
    reward_ranks as (
      select
        ${playerNotifications.playerId} as player_id,
        min((${playerNotifications.payload} ->> 'placement')::int)
          filter (where ${playerNotifications.payload} ->> 'reason' = ${hourRewardReason}) as hour_rank,
        min((${playerNotifications.payload} ->> 'placement')::int)
          filter (where ${playerNotifications.payload} ->> 'reason' = ${roundRewardReason}) as round_rank,
        min((${playerNotifications.payload} ->> 'placement')::int)
          filter (where ${playerNotifications.payload} ->> 'reason' = ${seasonRewardReason}) as season_rank
      from ${playerNotifications}
      where ${playerNotifications.type} = 'system'
        and ${playerNotifications.playerId} in (select player_id from player_page)
      group by ${playerNotifications.playerId}
    )
    select
      player_page.player_id as "playerId",
      player_page.level as "level",
      (coalesce(finished_goals.goals, 0) + coalesce(in_progress_goals.goals, 0))::int as "totalGoals",
      player_page.player_id in (
        select ${itemUsageLogs.playerId}
        from ${itemUsageLogs}
        where ${itemUsageLogs.playerId} is not null
          and ${itemUsageLogs.reason} = ${vipUsageReason}
      ) as "hasActivatedVip",
      player_page.player_id in (
        select ${itemPurchaseLogs.playerId}
        from ${itemPurchaseLogs}
        where ${itemPurchaseLogs.playerId} is not null
      ) as "hasPurchased",
      coalesce(memberships.memberships_count, 0)::int as "clubMembershipsCount",
      coalesce(memberships.is_president, false) as "isPresident",
      reward_ranks.hour_rank as "bestHourRank",
      reward_ranks.round_rank as "bestRoundRank",
      reward_ranks.season_rank as "bestSeasonRank",
      player_page.player_id in (
        select ${seasonRecordHolders.playerId}
        from ${seasonRecordHolders}
        join ${seasonRecords} on ${seasonRecords.id} = ${seasonRecordHolders.seasonRecordId}
        join ${rewardPayouts}
          on ${rewardPayouts.type} = 'season_record'
          and ${rewardPayouts.periodKey} = ${seasonRecords.seasonId} || ':' || ${seasonRecords.type}
      ) as "hasHeldSeasonRecord"
    from player_page
    left join finished_goals on finished_goals.player_id = player_page.player_id
    left join in_progress_goals on in_progress_goals.player_id = player_page.player_id
    left join memberships on memberships.player_id = player_page.player_id
    left join reward_ranks on reward_ranks.player_id = player_page.player_id
    order by player_page.player_id
  `);

  return result.rows as PlayerAchievementProgressRow[];
}
