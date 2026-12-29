import { ACHIEVEMENTS, type AchievementCode } from "@/config/achievements";
import { db } from "@/lib/drizzle";
import {
  listPlayerAchievementProgress,
  type PlayerAchievementProgressRow,
} from "@/repositories/achievementsRepository";
import { unlockAchievements } from "@/services/achievements";
import { HOUR_LEADERBOARD_REWARD_REASON } from "@/services/hourLeaderboardRewardsService";
import { ROUND_LEADERBOARD_REWARD_REASON } from "@/services/roundLeaderboardRewardsService";
import { SEASON_LEADERBOARD_REWARD_REASON } from "@/services/seasonLeaderboardRewardsService";
import { VIP_USAGE_REASON } from "@/services/vip";

const BACKFILL_BATCH_SIZE = 500;

const HAS_EVENT_BY_CODE: Partial<
  Record<AchievementCode, (progress: PlayerAchievementProgressRow) => boolean>
> = {
  first_vip_activated: (progress) => progress.hasActivatedVip,
  first_purchase: (progress) => progress.hasPurchased,
  joined_club: (progress) => progress.clubMembershipsCount >= 1,
  first_transfer: (progress) => progress.clubMembershipsCount >= 2,
  // Past presidencies are not stored, so only the current presidents are found.
  became_president: (progress) => progress.isPresident,
  season_record_holder: (progress) => progress.hasHeldSeasonRecord,
};

function isRankReached(bestRank: number | null, threshold: number): boolean {
  return bestRank !== null && bestRank <= threshold;
}

function listReachedAchievementCodes(progress: PlayerAchievementProgressRow): AchievementCode[] {
  return ACHIEVEMENTS.filter(({ code, rule }) => {
    switch (rule.type) {
      case "total_goals":
        return progress.totalGoals >= rule.threshold;
      case "level":
        return progress.level >= rule.threshold;
      case "hour_rank":
        return isRankReached(progress.bestHourRank, rule.threshold);
      case "round_rank":
        return isRankReached(progress.bestRoundRank, rule.threshold);
      case "season_rank":
        return isRankReached(progress.bestSeasonRank, rule.threshold);
      case "event":
        return HAS_EVENT_BY_CODE[code]?.(progress) ?? false;
    }
  }).map((achievement) => achievement.code);
}

export interface BackfillAchievementsParams {
  shouldNotify: boolean;
}

export interface BackfillAchievementsResult {
  checkedPlayersCount: number;
  unlockedAchievementsCount: number;
}

// Idempotent: each batch is saved on its own, so it can be stopped and run again.
export async function backfillAchievements({
  shouldNotify,
}: BackfillAchievementsParams): Promise<BackfillAchievementsResult> {
  let afterPlayerId: string | null = null;
  let checkedPlayersCount = 0;
  let unlockedAchievementsCount = 0;

  while (true) {
    const progressRows: PlayerAchievementProgressRow[] = await listPlayerAchievementProgress({
      db,
      afterPlayerId,
      limit: BACKFILL_BATCH_SIZE,
      vipUsageReason: VIP_USAGE_REASON,
      hourRewardReason: HOUR_LEADERBOARD_REWARD_REASON,
      roundRewardReason: ROUND_LEADERBOARD_REWARD_REASON,
      seasonRewardReason: SEASON_LEADERBOARD_REWARD_REASON,
    });

    if (progressRows.length === 0) {
      return { checkedPlayersCount, unlockedAchievementsCount };
    }

    unlockedAchievementsCount += await unlockAchievements({
      unlocks: progressRows.flatMap((progress) =>
        listReachedAchievementCodes(progress).map((achievementCode) => ({
          playerId: progress.playerId,
          achievementCode,
        }))
      ),
      shouldNotify,
    });

    checkedPlayersCount += progressRows.length;
    afterPlayerId = progressRows[progressRows.length - 1].playerId;
  }
}
