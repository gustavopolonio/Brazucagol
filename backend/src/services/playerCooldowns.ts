import { z } from "zod";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { AUTO_GOAL_SCHEDULE_KEY } from "@/redis/keys/gameplayPresence";
import { getPlayerById, getPlayerIdByUserId } from "@/repositories/playerRepository";
import { buildCooldownKey } from "@/services/cooldown";
import { isPlayerOffline } from "@/services/gameplayPresenceStore";
import { GoalActionType } from "@/types/goal.types";
import { isVipActive } from "@/utils/gameplay";

export const playerCooldownsSchema = z.strictObject({
  remainingMilliseconds: z.strictObject({
    penalty: z.number().int().nonnegative(),
    free_kick: z.number().int().nonnegative(),
    trail: z.number().int().nonnegative(),
  }),
  isVipActive: z.boolean(),
  isAutoGoalActive: z.boolean(),
});

export type PlayerCooldowns = z.infer<typeof playerCooldownsSchema>;

interface GetCooldownRemainingMillisecondsProps {
  playerId: string;
  actionType: GoalActionType;
}

async function getCooldownRemainingMilliseconds({
  playerId,
  actionType,
}: GetCooldownRemainingMillisecondsProps): Promise<number> {
  const remainingMilliseconds = await redisClient.pttl(buildCooldownKey({ playerId, actionType }));

  // PTTL is -2 when the key is missing and -1 when it has no expiration (0 in tryAcquireCooldown too)
  return Math.max(0, remainingMilliseconds);
}

async function isAutoGoalActive(playerId: string): Promise<boolean> {
  const [isOffline, nextAutoGoalTimestamp] = await Promise.all([
    isPlayerOffline(playerId),
    redisClient.zscore(AUTO_GOAL_SCHEDULE_KEY, playerId),
  ]);

  return !isOffline && nextAutoGoalTimestamp !== null;
}

interface GetLoggedPlayerCooldownsParams {
  userId: string;
}

export async function getLoggedPlayerCooldowns({
  userId,
}: GetLoggedPlayerCooldownsParams): Promise<PlayerCooldowns> {
  const loggedPlayer = await getPlayerIdByUserId({ db, userId });

  if (!loggedPlayer) {
    throw new Error("Player not found.");
  }

  const playerId = loggedPlayer.id;
  const [player, penalty, freeKick, trail, hasActiveAutoGoal] = await Promise.all([
    getPlayerById({ db, playerId }),
    getCooldownRemainingMilliseconds({ playerId, actionType: "penalty" }),
    getCooldownRemainingMilliseconds({ playerId, actionType: "free_kick" }),
    getCooldownRemainingMilliseconds({ playerId, actionType: "trail" }),
    isAutoGoalActive(playerId),
  ]);

  if (!player) {
    throw new Error("Player not found.");
  }

  return {
    remainingMilliseconds: { penalty, free_kick: freeKick, trail },
    isVipActive: isVipActive(player.vipExpiresAt, new Date()),
    isAutoGoalActive: hasActiveAutoGoal,
  };
}
