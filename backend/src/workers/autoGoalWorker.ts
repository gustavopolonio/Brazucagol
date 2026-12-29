import crypto from "node:crypto";
import { env } from "@/env";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { getPlayerClubMembership } from "@/repositories/clubMembersRepository";
import {
  getInProgressMatchByClubIdForUpdate,
  incrementMatchGoals,
} from "@/repositories/matchRepository";
import {
  ensurePlayerRoundStatsExists,
  incrementPlayerRoundStatsColumns,
} from "@/repositories/playerRoundStatsRepository";
import { getPlayerById } from "@/repositories/playerRepository";
import { getLevelForTotalGoals } from "@/repositories/levelsRepository";
import { getPlayerTotalStats } from "@/repositories/playerTotalStatsRepository";
import {
  capCooldownsIfVipWasActivated,
  clearGameplayPresence,
  isPlayerOffline,
} from "@/services/gameplayPresenceStore";
import { doesGoalCountForClub } from "@/services/cup/squad";
import { resolveScoringSide } from "@/services/scoringSide";
import { updateLeaderboardsForMatchGoal } from "@/services/leaderboardService";
import {
  evaluateGoalAchievements,
  type EvaluateGoalAchievementsParams,
} from "@/services/achievements";
import { publishMatchScoreUpdated } from "@/services/matchScore";
import { AUTO_GOAL_SCHEDULE_KEY } from "@/redis/keys/gameplayPresence";
import { AUTO_GOAL_SCORED_CHANNEL, buildAutoGoalClaimKey } from "@/redis/keys/autoGoal";
import { getNextAutoGoalTimestamp, resolveCooldownTtlInSeconds } from "@/utils/gameplay";
import { updatePlayerLevel } from "@/repositories/playerRepository";

const AUTO_GOAL_CLAIM_TTL_SECONDS = 120;

const RELEASE_AUTO_GOAL_CLAIM_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

let isAutoGoalWorkerTickRunning = false;

type AutoGoalProcessResult =
  | {
      status: "scored";
      cooldownTtlInSeconds: number;
      matchId: string;
      achievementProgress: EvaluateGoalAchievementsParams;
      goalResult: {
        status: "scored";
        matchId: string;
        playerId: string;
        actionType: "auto";
        homeGoals: number;
        awayGoals: number;
        playerLevel: number;
        effectiveTotalGoals: number;
      };
    }
  | { status: "match_not_found" }
  | { status: "clear_presence" };

async function tryAcquireAutoGoalClaim(playerId: string): Promise<string | null> {
  const claimKey = buildAutoGoalClaimKey(playerId);
  const claimToken = crypto.randomUUID();

  try {
    const setResult = await redisClient.set(
      claimKey,
      claimToken,
      "EX",
      AUTO_GOAL_CLAIM_TTL_SECONDS,
      "NX"
    );

    return setResult === "OK" ? claimToken : null;
  } catch (error) {
    console.error(`Failed to acquire auto-goal claim for player ${playerId}`, error);
    return null;
  }
}

async function releaseAutoGoalClaimIfTokenMatches(
  playerId: string,
  claimToken: string
): Promise<void> {
  const claimKey = buildAutoGoalClaimKey(playerId);

  try {
    await redisClient.eval(RELEASE_AUTO_GOAL_CLAIM_SCRIPT, 1, claimKey, claimToken);
  } catch (error) {
    console.warn(`Failed to release auto-goal claim for player ${playerId}`, error);
  }
}

async function isPlayerStillDue(playerId: string, now: number): Promise<boolean> {
  const scheduledScore = await redisClient.zscore(AUTO_GOAL_SCHEDULE_KEY, playerId);

  if (!scheduledScore) {
    return false;
  }

  const scheduledTimestamp = Number(scheduledScore);

  if (!Number.isFinite(scheduledTimestamp)) {
    return false;
  }

  return scheduledTimestamp <= now;
}

// XX: never put back a player whose presence was cleared in the meantime
async function rescheduleAutoGoal(playerId: string, nextTimestamp: number): Promise<void> {
  await redisClient.zadd(AUTO_GOAL_SCHEDULE_KEY, "XX", nextTimestamp, playerId);
}

async function rescheduleAutoGoalAfterError(
  playerId: string,
  nextTimestamp: number
): Promise<void> {
  try {
    await rescheduleAutoGoal(playerId, nextTimestamp);
  } catch (error) {
    console.error(`Failed to reschedule auto-goal for player ${playerId}`, error);
  }
}

async function processAutoGoalForPlayer(playerId: string, now: number): Promise<void> {
  let timestampAfterScoredGoal: number | null = null;
  let scoredCooldownTtlInSeconds: number | null = null;

  try {
    const isOffline = await isPlayerOffline(playerId, now);

    if (isOffline) {
      await clearGameplayPresence(playerId);
      return;
    }

    const currentTime = new Date();
    const result = await db.transaction(async (transaction): Promise<AutoGoalProcessResult> => {
      const player = await getPlayerById({ db: transaction, playerId });

      if (!player) {
        return { status: "clear_presence" };
      }

      const playerClubMembership = await getPlayerClubMembership({
        db: transaction,
        playerId,
      });

      if (!playerClubMembership) {
        return { status: "clear_presence" };
      }

      const match = await getInProgressMatchByClubIdForUpdate({
        db: transaction,
        clubId: playerClubMembership.clubId,
      });

      if (!match) {
        return { status: "match_not_found" };
      }

      if (!match.clubHomeId || !match.clubAwayId) {
        return { status: "clear_presence" };
      }

      const scoringSide = resolveScoringSide({
        playerClubId: playerClubMembership.clubId,
        matchClubHomeId: match.clubHomeId,
        matchClubAwayId: match.clubAwayId,
      });

      if (!scoringSide) {
        return { status: "clear_presence" };
      }

      await ensurePlayerRoundStatsExists({
        db: transaction,
        playerId,
        matchId: match.id,
      });

      // Auto goals always score by design: there is no probability roll, every attempt is a goal
      const updatedPlayerRoundStats = await incrementPlayerRoundStatsColumns({
        db: transaction,
        playerId,
        matchId: match.id,
        columnNames: ["autoGoalAttempts", "autoGoal"],
      });

      const isClubGoal = await doesGoalCountForClub({
        db: transaction,
        match,
        clubId: playerClubMembership.clubId,
        playerId,
      });

      const updatedMatch = isClubGoal
        ? await incrementMatchGoals({ db: transaction, matchId: match.id, scoringSide })
        : match;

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

      const cooldownTtlInSeconds = resolveCooldownTtlInSeconds(player.vipExpiresAt, currentTime);

      return {
        status: "scored",
        cooldownTtlInSeconds,
        matchId: match.id,
        achievementProgress: {
          playerId,
          didScore: true,
          matchGoals,
          totalGoals: effectiveTotalGoals,
          previousLevel: player.level,
          level: playerLevel,
        },
        goalResult: {
          status: "scored",
          matchId: match.id,
          playerId,
          actionType: "auto",
          homeGoals: updatedMatch.homeGoals,
          awayGoals: updatedMatch.awayGoals,
          playerLevel,
          effectiveTotalGoals,
        },
      };
    });

    if (result.status === "scored") {
      await evaluateGoalAchievements(result.achievementProgress);

      scoredCooldownTtlInSeconds = result.cooldownTtlInSeconds;
      timestampAfterScoredGoal = getNextAutoGoalTimestamp(
        currentTime.getTime(),
        result.cooldownTtlInSeconds
      );

      await redisClient.zadd(AUTO_GOAL_SCHEDULE_KEY, timestampAfterScoredGoal, playerId);
      await publishMatchScoreUpdated(result.matchId);
      await updateLeaderboardsForMatchGoal({ playerId, matchId: result.matchId });
      try {
        await redisClient.publish(AUTO_GOAL_SCORED_CHANNEL, JSON.stringify(result.goalResult));
      } catch (error) {
        console.warn("Failed to publish auto-goal result", error);
      }
    }

    if (result.status === "match_not_found") {
      await rescheduleAutoGoal(playerId, Date.now() + env.AUTO_GOAL_NO_MATCH_RETRY_DELAY_MS);
    }

    if (result.status === "clear_presence") {
      await clearGameplayPresence(playerId);
    }
  } catch (error) {
    // An error after the goal was saved must not retry early, or the player would score twice
    await rescheduleAutoGoalAfterError(
      playerId,
      timestampAfterScoredGoal ?? Date.now() + env.AUTO_GOAL_RETRY_DELAY_MS
    );
    throw error;
  } finally {
    // Runs after the error reschedule too, which writes the same uncapped timestamp again
    if (scoredCooldownTtlInSeconds !== null) {
      await capCooldownsIfVipWasActivated({
        playerId,
        appliedCooldownTtlInSeconds: scoredCooldownTtlInSeconds,
      });
    }
  }
}

export async function runAutoGoalWorkerOnce() {
  const now = Date.now();
  const duePlayers = await redisClient.zrangebyscore(AUTO_GOAL_SCHEDULE_KEY, 0, now);

  for (const playerId of duePlayers) {
    const claimToken = await tryAcquireAutoGoalClaim(playerId);

    if (!claimToken) {
      continue;
    }

    try {
      const stillDue = await isPlayerStillDue(playerId, now);

      if (!stillDue) {
        continue;
      }

      await processAutoGoalForPlayer(playerId, now);
    } catch (error) {
      console.error(`Auto-goal processing failed for player ${playerId}`, error);
    } finally {
      await releaseAutoGoalClaimIfTokenMatches(playerId, claimToken);
    }
  }
}

interface StartAutoGoalWorkerProps {
  intervalMilliseconds?: number;
}

export function startAutoGoalWorker({
  intervalMilliseconds = env.AUTO_GOAL_WORKER_INTERVAL_MS,
}: StartAutoGoalWorkerProps = {}) {
  const runTick = async () => {
    if (isAutoGoalWorkerTickRunning) {
      return;
    }

    isAutoGoalWorkerTickRunning = true;

    try {
      await runAutoGoalWorkerOnce();
    } catch (error) {
      console.error("Auto-goal worker tick failed", error);
    } finally {
      isAutoGoalWorkerTickRunning = false;
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startAutoGoalWorker();
