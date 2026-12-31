import {
  ACHIEVEMENTS,
  type AchievementCode,
  type AchievementRankRuleType,
} from "@/config/achievements";
import { db } from "@/lib/drizzle";
import {
  insertMissingPlayerAchievements,
  listPlayerAchievements,
  upsertAchievements,
} from "@/repositories/achievementsRepository";
import { getPlayerById, getPlayerIdByUserId } from "@/repositories/playerRepository";
import { createAndDeliverNotificationsBestEffort } from "@/services/notification";

export interface AchievementUnlock {
  playerId: string;
  achievementCode: AchievementCode;
}

const ACHIEVEMENT_BY_CODE = new Map(
  ACHIEVEMENTS.map((achievement) => [achievement.code, achievement])
);

export async function syncAchievements(): Promise<void> {
  await upsertAchievements({
    db,
    achievementsToUpsert: ACHIEVEMENTS.map(({ code, name, description, iconKey }) => ({
      code,
      name,
      description,
      iconKey,
    })),
  });
}

export async function syncAchievementsBestEffort(): Promise<void> {
  try {
    await syncAchievements();
  } catch (error) {
    console.error("[achievement] failed to sync achievements", error);
  }
}

interface UnlockAchievementsParams {
  unlocks: AchievementUnlock[];
  shouldNotify?: boolean;
}

// Idempotent: achievements the player already has are skipped and not notified again.
export async function unlockAchievements({
  unlocks,
  shouldNotify = true,
}: UnlockAchievementsParams): Promise<number> {
  const createdUnlocks = await insertMissingPlayerAchievements({ db, unlocks });

  if (shouldNotify) {
    await createAndDeliverNotificationsBestEffort(
      createdUnlocks.map(({ playerId, achievementCode }) => {
        const achievement = ACHIEVEMENT_BY_CODE.get(achievementCode as AchievementCode)!;

        return {
          playerId,
          type: "achievement_unlocked",
          payload: {
            achievementCode,
            name: achievement.name,
            description: achievement.description,
            iconKey: achievement.iconKey,
          },
        };
      })
    );
  }

  return createdUnlocks.length;
}

// Never throws. Call it only after the main action is committed, never inside its transaction.
async function unlockAchievementsBestEffort(unlocks: AchievementUnlock[]): Promise<void> {
  if (unlocks.length === 0) {
    return;
  }

  try {
    await unlockAchievements({ unlocks });
  } catch (error) {
    console.error(
      `[achievement] failed to unlock ${unlocks
        .map(({ playerId, achievementCode }) => `${playerId}:${achievementCode}`)
        .join(",")}`,
      error
    );
  }
}

// Never throws. Call it only after the main action is committed.
export async function unlockAchievement(
  playerId: string,
  achievementCode: AchievementCode
): Promise<void> {
  await unlockAchievementForPlayers([playerId], achievementCode);
}

// Never throws. Call it only after the main action is committed.
export async function unlockAchievementForPlayers(
  playerIds: string[],
  achievementCode: AchievementCode
): Promise<void> {
  await unlockAchievementsBestEffort(playerIds.map((playerId) => ({ playerId, achievementCode })));
}

export interface EvaluateGoalAchievementsParams {
  playerId: string;
  didScore: boolean;
  // Goals of the player in the current match, including this one.
  matchGoals: number;
  totalGoals: number;
  previousLevel: number;
  level: number;
}

// Runs on every goal attempt and only touches the database when a threshold was just crossed.
// The first goal of each match checks every threshold already reached (one insert per player per
// match). It covers totals that jump by more than one goal, which happens when goals scored for a
// previous club in the same round are added at the end of it, and retries unlocks that failed.
// Never throws.
export async function evaluateGoalAchievements({
  playerId,
  didScore,
  matchGoals,
  totalGoals,
  previousLevel,
  level,
}: EvaluateGoalAchievementsParams): Promise<void> {
  const isFirstGoalOfMatch = didScore && matchGoals === 1;
  const checkedTotalGoals = isFirstGoalOfMatch ? 0 : totalGoals - (didScore ? 1 : 0);
  const checkedLevel = isFirstGoalOfMatch ? 0 : previousLevel;

  const crossedAchievements = ACHIEVEMENTS.filter(({ rule }) => {
    if (rule.type === "total_goals") {
      return rule.threshold > checkedTotalGoals && rule.threshold <= totalGoals;
    }

    if (rule.type === "level") {
      return rule.threshold > checkedLevel && rule.threshold <= level;
    }

    return false;
  });

  await unlockAchievementsBestEffort(
    crossedAchievements.map((achievement) => ({ playerId, achievementCode: achievement.code }))
  );
}

export interface EvaluateRankAchievementsParams {
  ruleType: AchievementRankRuleType;
  rankedPlayers: Array<{ playerId: string; placement: number }>;
}

// Never throws. Call it only after the rewards are committed.
export async function evaluateRankAchievements({
  ruleType,
  rankedPlayers,
}: EvaluateRankAchievementsParams): Promise<void> {
  await unlockAchievementsBestEffort(
    ACHIEVEMENTS.flatMap(({ code, rule }) =>
      rule.type === ruleType
        ? rankedPlayers
            .filter((rankedPlayer) => rankedPlayer.placement <= rule.threshold)
            .map((rankedPlayer) => ({ playerId: rankedPlayer.playerId, achievementCode: code }))
        : []
    )
  );
}

export interface GetLoggedPlayerAchievementsParams {
  userId: string;
}

export async function getLoggedPlayerAchievements({ userId }: GetLoggedPlayerAchievementsParams) {
  const player = await getPlayerIdByUserId({ db, userId });

  if (!player) {
    throw new Error("Player not found.");
  }

  return { achievements: await listAchievementsWithUnlocks(player.id) };
}

// Every achievement of the game, also the ones that the player does not have.
export async function listAchievementsWithUnlocks(playerId: string) {
  const playerAchievements = await listPlayerAchievements({ db, playerId });
  const unlockedAtByCode = new Map(
    playerAchievements.map((playerAchievement) => [
      playerAchievement.code,
      playerAchievement.unlockedAt,
    ])
  );

  return ACHIEVEMENTS.map(({ code, name, description, iconKey }) => ({
    code,
    name,
    description,
    iconKey,
    isUnlocked: unlockedAtByCode.has(code),
    unlockedAt: unlockedAtByCode.get(code) ?? null,
  }));
}

export interface GetPlayerAchievementsParams {
  playerId: string;
}

export async function getPlayerAchievements({ playerId }: GetPlayerAchievementsParams) {
  const player = await getPlayerById({ db, playerId });

  if (!player) {
    throw new Error("Player not found.");
  }

  return {
    achievements: await listPlayerAchievements({ db, playerId }),
  };
}
