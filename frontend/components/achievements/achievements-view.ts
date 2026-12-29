import type { PlayerAchievement } from "@/lib/achievements-api";
import type { Unverified } from "@/lib/game-data-api";
import type { PlayerNotificationPayload } from "@/lib/socket-events";

import { formatBrasiliaLongDate } from "../../lib/brasiliaTime.ts";

export type AchievementItem = Pick<PlayerAchievement, "code" | "description" | "iconKey" | "isUnlocked" | "name"> & {
  statusText: string;
};

export type AchievementsProgress = {
  progressPercent: number;
  text: string;
};

function getStatusText({ isUnlocked, unlockedAt }: PlayerAchievement): string {
  if (!isUnlocked) {
    return "Bloqueada";
  }

  return unlockedAt ? `Desbloqueada em ${formatBrasiliaLongDate(new Date(unlockedAt))}` : "Desbloqueada";
}

export function toAchievementItem(achievement: PlayerAchievement): AchievementItem {
  const { code, description, iconKey, isUnlocked, name } = achievement;

  return { code, description, iconKey, isUnlocked, name, statusText: getStatusText(achievement) };
}

export function getAchievementsProgress(achievementItems: AchievementItem[]): AchievementsProgress {
  const unlockedCount = achievementItems.filter(({ isUnlocked }) => isUnlocked).length;
  const totalCount = achievementItems.length;

  return {
    progressPercent: totalCount > 0 ? (unlockedCount / totalCount) * 100 : 0,
    text: `${unlockedCount} de ${totalCount} conquistas desbloqueadas`,
  };
}

/** The event of the socket is not checked by the types. */
export function isAchievementUnlock(notification: unknown): boolean {
  return (notification as Unverified<PlayerNotificationPayload>)?.type === "achievement_unlocked";
}

/** `null` when the notification does not have it. */
export function getUnlockedAchievementName(notification: unknown): string | null {
  const payload = (notification as Unverified<PlayerNotificationPayload>)?.payload as Unverified<{ name: string }>;

  return typeof payload?.name === "string" && payload.name ? payload.name : null;
}

/** One goal can unlock more than one achievement. */
export function getUnlockNoticeText(achievementNames: (string | null)[]): string {
  const knownNames = achievementNames.filter((achievementName) => achievementName !== null);
  const text = achievementNames.length === 1
    ? "Conquista desbloqueada"
    : `${achievementNames.length} conquistas desbloqueadas`;

  return knownNames.length > 0 ? `${text}: ${knownNames.join(", ")}` : text;
}
