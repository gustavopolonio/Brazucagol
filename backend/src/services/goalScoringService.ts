import { db } from "@/lib/drizzle";
import { env } from "@/env";
import { releaseCooldownIfTokenMatches, tryAcquireCooldown } from "@/services/cooldown";
import {
  capCooldownsIfVipWasActivated,
  clearGameplayPresence,
  isPlayerOffline,
} from "@/services/gameplayPresenceStore";
import { resolveCooldownTtlInSeconds } from "@/utils/gameplay";
import { getPlayerClubMembership } from "@/repositories/clubMembersRepository";
import { getLevelForTotalGoals } from "@/repositories/levelsRepository";
import {
  getMatchByIdForUpdate,
  incrementMatchGoals,
  type MatchRow,
} from "@/repositories/matchRepository";
import {
  getPlayerById,
  incrementPlayerCoins,
  updatePlayerLevel,
} from "@/repositories/playerRepository";
import {
  AttemptColumnName,
  GoalColumnName,
  ensurePlayerRoundStatsExists,
  incrementPlayerRoundStatsColumns,
} from "@/repositories/playerRoundStatsRepository";
import { getPlayerTotalStats } from "@/repositories/playerTotalStatsRepository";
import { GoalActionType } from "@/types/goal.types";
import { doesGoalCountForClub } from "@/services/cup/squad";
import { resolveScoringSide } from "@/services/scoringSide";
import { updateLeaderboardsForMatchGoal } from "@/services/leaderboardService";
import {
  evaluateGoalAchievements,
  type EvaluateGoalAchievementsParams,
} from "@/services/achievements";
import { publishMatchScoreUpdated } from "@/services/matchScore";

type GoalAttemptResolved = {
  matchId: string;
  playerId: string;
  actionType: GoalActionType;
  homeGoals: number;
  awayGoals: number;
  playerLevel: number;
  effectiveTotalGoals: number;
};

export type GoalActionResult =
  | ({
      status: "scored";
    } & GoalAttemptResolved)
  | ({
      status: "missed";
    } & GoalAttemptResolved)
  | {
      status: "cooldown";
      ttlRemainingSeconds: number;
    }
  | {
      status: "cooldown_unavailable";
    }
  | {
      status: "match_not_in_progress";
    }
  | {
      status: "offline";
    };

interface AttemptGoalActionProps {
  playerId: string;
  matchId: string;
  actionType: GoalActionType;
}

// TODO: don't know if this file is the best place for this function
function getPlayerRoundStatsColumns(actionType: GoalActionType): {
  goalColumnName: GoalColumnName;
  attemptColumnName: AttemptColumnName;
} {
  if (actionType === "auto") {
    return { goalColumnName: "autoGoal", attemptColumnName: "autoGoalAttempts" };
  }
  if (actionType === "penalty") {
    return { goalColumnName: "penaltyGoal", attemptColumnName: "penaltyAttempts" };
  }
  if (actionType === "free_kick") {
    return { goalColumnName: "freeKickGoal", attemptColumnName: "freeKickAttempts" };
  }
  if (actionType === "trail") {
    return { goalColumnName: "trailGoal", attemptColumnName: "trailAttempts" };
  }

  throw new Error(`Unsupported action type: ${actionType}`);
}

type ManualGoalActionType = Exclude<GoalActionType, "auto">;

const GOAL_PROBABILITY_BY_ACTION: Record<ManualGoalActionType, number> = {
  penalty: env.GOAL_PROBABILITY_PENALTY,
  free_kick: env.GOAL_PROBABILITY_FREE_KICK,
  trail: env.GOAL_PROBABILITY_TRAIL,
};

const COIN_REWARD_BY_ACTION: Partial<Record<GoalActionType, number>> = {
  penalty: 10,
  free_kick: 15,
  trail: 25,
};

function rollGoalScoringChance(actionType: ManualGoalActionType) {
  return Math.random() < GOAL_PROBABILITY_BY_ACTION[actionType];
}

function resolveCoinReward(actionType: GoalActionType): number {
  return COIN_REWARD_BY_ACTION[actionType] ?? 0;
}

export async function attemptGoalAction({
  playerId,
  matchId,
  actionType,
}: AttemptGoalActionProps): Promise<GoalActionResult> {
  let cooldownToken: string | null = null;
  let achievementProgress: EvaluateGoalAchievementsParams | null = null;
  let acquiredCooldownTtlInSeconds: number | null = null;

  try {
    if (actionType === "auto") {
      throw new Error("Auto goals are handled by the auto-goal worker.");
    }

    const isOffline = await isPlayerOffline(playerId);

    if (isOffline) {
      await clearGameplayPresence(playerId);
      return { status: "offline" };
    }

    const goalAttemptResult: GoalActionResult = await db.transaction(async (transaction) => {
      const match = await getMatchByIdForUpdate({ db: transaction, matchId });

      if (!match) {
        throw new Error("Match not found.");
      }

      if (match.status !== "in_progress") {
        return { status: "match_not_in_progress" };
      }

      if (!match.clubHomeId || !match.clubAwayId) {
        throw new Error("Match is missing club assignments.");
      }

      const player = await getPlayerById({ db: transaction, playerId });

      if (!player) {
        throw new Error("Player not found.");
      }

      const playerClubMembership = await getPlayerClubMembership({
        db: transaction,
        playerId,
      });

      if (!playerClubMembership) {
        throw new Error("Player does not belong to a club.");
      }

      const scoringSide = resolveScoringSide({
        playerClubId: playerClubMembership.clubId,
        matchClubHomeId: match.clubHomeId,
        matchClubAwayId: match.clubAwayId,
      });

      if (!scoringSide) {
        throw new Error("Player does not belong to a match club.");
      }

      const currentTime = new Date();
      const cooldownTtlInSeconds = resolveCooldownTtlInSeconds(player.vipExpiresAt, currentTime);

      const cooldownResult = await tryAcquireCooldown({
        playerId,
        actionType,
        ttlInSeconds: cooldownTtlInSeconds,
      });

      if (!cooldownResult.acquired) {
        if ("ttlRemainingSeconds" in cooldownResult) {
          return {
            status: "cooldown",
            ttlRemainingSeconds: cooldownResult.ttlRemainingSeconds,
          };
        }

        return { status: "cooldown_unavailable" };
      }

      cooldownToken = cooldownResult.token;
      acquiredCooldownTtlInSeconds = cooldownTtlInSeconds;

      await ensurePlayerRoundStatsExists({
        db: transaction,
        playerId,
        matchId,
      });

      const { goalColumnName, attemptColumnName } = getPlayerRoundStatsColumns(actionType);

      const updatedPlayerRoundStatsAfterAttempt = await incrementPlayerRoundStatsColumns({
        db: transaction,
        playerId,
        matchId,
        columnNames: [attemptColumnName],
      });

      const didScore = rollGoalScoringChance(actionType);
      let updatedPlayerRoundStats = updatedPlayerRoundStatsAfterAttempt;
      let updatedMatch: MatchRow = match;

      if (didScore) {
        updatedPlayerRoundStats = await incrementPlayerRoundStatsColumns({
          db: transaction,
          playerId,
          matchId,
          columnNames: [goalColumnName],
        });

        const isClubGoal = await doesGoalCountForClub({
          db: transaction,
          match,
          clubId: playerClubMembership.clubId,
          playerId,
        });

        if (isClubGoal) {
          updatedMatch = await incrementMatchGoals({
            db: transaction,
            matchId,
            scoringSide,
          });
        }

        const coinReward = resolveCoinReward(actionType);

        if (coinReward > 0) {
          const updatedPlayerCoins = await incrementPlayerCoins({
            db: transaction,
            playerId,
            amount: coinReward,
          });

          if (!updatedPlayerCoins) {
            throw new Error("Unable to reward player coins for goal.");
          }
        }
      }

      const playerTotalStats = await getPlayerTotalStats({ db: transaction, playerId });

      if (!playerTotalStats) {
        throw new Error("Player total stats not found.");
      }

      const matchGoals =
        updatedPlayerRoundStats.autoGoal +
        updatedPlayerRoundStats.penaltyGoal +
        updatedPlayerRoundStats.freeKickGoal +
        updatedPlayerRoundStats.trailGoal;

      const effectiveTotalGoals =
        playerTotalStats.autoGoal +
        playerTotalStats.penaltyGoal +
        playerTotalStats.freeKickGoal +
        playerTotalStats.trailGoal +
        matchGoals;

      const nextLevel = await getLevelForTotalGoals({
        db: transaction,
        totalGoals: effectiveTotalGoals,
      });

      let playerLevel = player.level;

      if (nextLevel && nextLevel.id > player.level) {
        await updatePlayerLevel({
          db: transaction,
          playerId,
          level: nextLevel.id,
        });
        playerLevel = nextLevel.id;
      }

      achievementProgress = {
        playerId,
        didScore,
        matchGoals,
        totalGoals: effectiveTotalGoals,
        previousLevel: player.level,
        level: playerLevel,
      };

      return {
        status: didScore ? "scored" : "missed",
        matchId,
        playerId,
        actionType,
        homeGoals: updatedMatch.homeGoals,
        awayGoals: updatedMatch.awayGoals,
        playerLevel,
        effectiveTotalGoals,
      };
    });

    if (acquiredCooldownTtlInSeconds !== null) {
      await capCooldownsIfVipWasActivated({
        playerId,
        appliedCooldownTtlInSeconds: acquiredCooldownTtlInSeconds,
      });
    }

    if (achievementProgress) {
      await evaluateGoalAchievements(achievementProgress);
    }

    if (goalAttemptResult?.status === "scored") {
      await publishMatchScoreUpdated(matchId);
      await updateLeaderboardsForMatchGoal({ playerId, matchId });
    }

    return goalAttemptResult;
  } catch (error) {
    if (cooldownToken) {
      // Roll back the cooldown if the transaction fails after acquisition -> player has the right to kick again, instantly
      await releaseCooldownIfTokenMatches({ playerId, actionType, token: cooldownToken });
    }
    throw error;
  }
}
