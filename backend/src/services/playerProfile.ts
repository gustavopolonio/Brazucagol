import { db } from "@/lib/drizzle";
import { getLevelWithNextRequirement } from "@/repositories/levelsRepository";
import { listPlayerInventoryItemsByPlayerId } from "@/repositories/playerItemsRepository";
import { getPlayerUnreadNotificationCount } from "@/repositories/playerNotificationsRepository";
import { getPlayerProfileByUserId } from "@/repositories/playerRepository";
import { getPlayerGoals } from "@/repositories/playerTotalStatsRepository";
import { getLatestStartedSeason } from "@/repositories/seasonRepository";
import { isVipActive } from "@/utils/gameplay";

interface GetLoggedPlayerProfileParams {
  userId: string;
}

export async function getLoggedPlayerProfile({ userId }: GetLoggedPlayerProfileParams) {
  const currentDate = new Date();
  const [player, season] = await Promise.all([
    getPlayerProfileByUserId({ db, userId }),
    getLatestStartedSeason({ db, currentDate }),
  ]);

  if (!player) {
    throw new Error("Player not found.");
  }

  const [level, goals, items, unreadNotificationsCount] = await Promise.all([
    getLevelWithNextRequirement({ db, levelId: player.level }),
    getPlayerGoals({ db, playerId: player.id, seasonId: season?.id ?? null }),
    listPlayerInventoryItemsByPlayerId({ db, playerId: player.id }),
    getPlayerUnreadNotificationCount({ db, playerId: player.id }),
  ]);

  const nextLevelRequiredTotalGoals = level?.nextLevelRequiredTotalGoals ?? null;

  return {
    id: player.id,
    name: player.name,
    level: {
      id: player.level,
      name: level?.name ?? null,
      iconUrl: level?.iconUrl ?? null,
      nextLevelRequiredTotalGoals,
      goalsToNextLevel:
        nextLevelRequiredTotalGoals === null
          ? null
          : Math.max(0, nextLevelRequiredTotalGoals - goals.totalGoals),
    },
    totalGoals: goals.totalGoals,
    seasonGoals: season ? goals.seasonGoals : null,
    coins: player.coins,
    vipExpiresAt: player.vipExpiresAt,
    isVipActive: isVipActive(player.vipExpiresAt, currentDate),
    club: player.club ? { ...player.club, role: player.clubRole } : null,
    // Club of a scheduled transfer, joined when the current round ends.
    nextClub: player.nextClub,
    items,
    unreadNotificationsCount,
  };
}
