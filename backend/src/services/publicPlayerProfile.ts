import { z } from "zod";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import { clubRoleEnum } from "@/db/schema";
import { db } from "@/lib/drizzle";
import { listPlayerCupTitles } from "@/repositories/cupRepository";
import { getPlayerHourGoals } from "@/repositories/leaderboardRepository";
import { listPlayerLeagueTitles } from "@/repositories/leagueStandingsRepository";
import {
  listPlayerRewardPlacementCounts,
  listPlayerSeasonPlacements,
  type PlayerRewardPlacementCountRow,
} from "@/repositories/playerNotificationsRepository";
import { getPublicPlayerProfileById } from "@/repositories/playerRepository";
import {
  getPlayerAllTimeRankingPosition,
  getPlayerProfileStats,
} from "@/repositories/playerTotalStatsRepository";
import { getLatestStartedSeason } from "@/repositories/seasonRepository";
import { listLatestTransferMovements } from "@/repositories/transferMovementsRepository";
import { listAchievementsWithUnlocks } from "@/services/achievements";
import { HOUR_LEADERBOARD_REWARD_REASON } from "@/services/hourLeaderboardRewardsService";
import { ROUND_LEADERBOARD_REWARD_REASON } from "@/services/roundLeaderboardRewardsService";
import { SEASON_LEADERBOARD_REWARD_REASON } from "@/services/seasonLeaderboardRewardsService";
import { toZonedHourKey } from "@/utils";
import { avatarConfigSchema, readStoredAvatarConfig } from "@/utils/avatarConfig";
import { clubKitSchema, readClubKit } from "@/utils/clubKit";

const MAX_PROFILE_TRANSFERS = 50;

const clubSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  logoUrl: z.string().nullable(),
});
const countSchema = z.number().int().nonnegative();
const conversionSchema = z.strictObject({ goals: countSchema, attempts: countSchema });
const placementCountsSchema = z.array(
  z.strictObject({
    placement: z.number().int().positive(),
    timesCount: z.number().int().positive(),
  })
);

/**
 * Response of `GET /players/:playerId/profile`, which anyone can read. It is strict, so a private field
 * (user, email, coins, VIP, items, mute of the chat...) that gets here by mistake is refused, not sent.
 */
export const publicPlayerProfileSchema = z.strictObject({
  id: z.uuid(),
  // DELETED_PLAYER_NAME when the player was deleted
  name: z.string(),
  isDeleted: z.boolean(),
  // Null when the player never saved one or was deleted
  avatar: avatarConfigSchema.nullable(),
  level: z.strictObject({
    id: z.number().int(),
    name: z.string().nullable(),
    iconUrl: z.string().nullable(),
  }),
  club: clubSchema
    .extend({
      role: z.enum(clubRoleEnum.enumValues),
      // Null when the club has none: the avatar wears the default one
      kit: clubKitSchema.nullable(),
    })
    .nullable(),
  stats: z.strictObject({
    // The position in GET /rankings/all-time, which only counts finished matches
    rankingPosition: z.number().int().positive().nullable(),
    // The goals and the attempts below include the match in progress
    totalGoals: countSchema,
    // Null when no season has started
    seasonGoals: countSchema.nullable(),
    // Null when no round is in progress
    roundGoals: countSchema.nullable(),
    hourGoals: countSchema,
    firstMatchAt: z.iso.datetime().nullable(),
    penalty: conversionSchema,
    freeKick: conversionSchema,
    trail: conversionSchema,
  }),
  // Every achievement of the game, like in GET /achievements
  achievements: z.array(
    z.strictObject({
      code: z.string(),
      name: z.string(),
      description: z.string(),
      iconKey: z.string(),
      isUnlocked: z.boolean(),
      unlockedAt: z.iso.datetime().nullable(),
    })
  ),
  clubTitles: z.array(
    z.strictObject({
      competitionType: z.enum(["league", "cup"]),
      competitionName: z.string(),
      titlesCount: z.number().int().positive(),
    })
  ),
  // Only the placements that the player already had, best one first
  rankingPlacements: z.strictObject({
    hour: placementCountsSchema,
    round: placementCountsSchema,
    season: placementCountsSchema,
  }),
  seasonPlacements: z.array(
    z.strictObject({ seasonName: z.string(), placement: z.number().int().positive() })
  ),
  // Completed transfers only, newest first
  transfers: z.array(
    z.strictObject({
      fromClub: clubSchema,
      toClub: clubSchema,
      transferredAt: z.iso.datetime(),
    })
  ),
});

export type PublicPlayerProfile = z.infer<typeof publicPlayerProfileSchema>;

function countTitles(
  competitionType: "league" | "cup",
  titles: Array<{ competitionName: string }>
): PublicPlayerProfile["clubTitles"] {
  const titlesCountByName = new Map<string, number>();

  for (const { competitionName } of titles) {
    titlesCountByName.set(competitionName, (titlesCountByName.get(competitionName) ?? 0) + 1);
  }

  return [...titlesCountByName].map(([competitionName, titlesCount]) => ({
    competitionType,
    competitionName,
    titlesCount,
  }));
}

interface GetPublicPlayerProfileParams {
  playerId: string;
}

// Null when the player does not exist. A deleted one keeps the history, without the name and the avatar.
export async function getPublicPlayerProfile({
  playerId,
}: GetPublicPlayerProfileParams): Promise<PublicPlayerProfile | null> {
  const currentDate = new Date();
  const [player, season] = await Promise.all([
    getPublicPlayerProfileById({ db, playerId }),
    getLatestStartedSeason({ db, currentDate }),
  ]);

  if (!player) {
    return null;
  }

  const [
    stats,
    rankingPosition,
    hourGoals,
    achievements,
    leagueTitles,
    cupTitles,
    placementCounts,
    seasonPlacements,
    transfers,
  ] = await Promise.all([
    getPlayerProfileStats({ db, playerId, seasonId: season?.id ?? null }),
    getPlayerAllTimeRankingPosition({ db, playerId }),
    getPlayerHourGoals({ playerId, hourKey: toZonedHourKey(currentDate) }),
    listAchievementsWithUnlocks(playerId),
    listPlayerLeagueTitles({ db, playerId }),
    listPlayerCupTitles({ db, playerId }),
    listPlayerRewardPlacementCounts({
      db,
      playerId,
      reasons: [
        HOUR_LEADERBOARD_REWARD_REASON,
        ROUND_LEADERBOARD_REWARD_REASON,
        SEASON_LEADERBOARD_REWARD_REASON,
      ],
    }),
    listPlayerSeasonPlacements({
      db,
      playerId,
      seasonRewardReason: SEASON_LEADERBOARD_REWARD_REASON,
    }),
    listLatestTransferMovements({ db, playerId, limit: MAX_PROFILE_TRANSFERS }),
  ]);

  // Created together with the player
  if (!stats) {
    throw new Error(`Player ${playerId} has no total stats.`);
  }

  const isDeleted = player.deletedAt !== null;
  const response = publicPlayerProfileSchema.safeParse({
    id: player.id,
    name: isDeleted ? DELETED_PLAYER_NAME : player.name,
    isDeleted,
    avatar: isDeleted ? null : player.avatar && readStoredAvatarConfig(player.avatar),
    level: { id: player.level, name: player.levelName, iconUrl: player.levelIconUrl },
    club: player.club
      ? { ...player.club, kit: readClubKit(player.club.kit), role: player.clubRole }
      : null,
    stats: {
      rankingPosition,
      totalGoals: stats.autoGoal + stats.penaltyGoal + stats.freeKickGoal + stats.trailGoal,
      seasonGoals: season ? stats.seasonGoals : null,
      roundGoals: stats.roundGoals,
      hourGoals,
      firstMatchAt: stats.firstMatchAt?.toISOString() ?? null,
      penalty: { goals: stats.penaltyGoal, attempts: stats.penaltyAttempts },
      freeKick: { goals: stats.freeKickGoal, attempts: stats.freeKickAttempts },
      trail: { goals: stats.trailGoal, attempts: stats.trailAttempts },
    },
    achievements: achievements.map((achievement) => ({
      ...achievement,
      unlockedAt: achievement.unlockedAt?.toISOString() ?? null,
    })),
    clubTitles: [...countTitles("league", leagueTitles), ...countTitles("cup", cupTitles)],
    rankingPlacements: {
      hour: getPlacementCounts(placementCounts, HOUR_LEADERBOARD_REWARD_REASON),
      round: getPlacementCounts(placementCounts, ROUND_LEADERBOARD_REWARD_REASON),
      season: getPlacementCounts(placementCounts, SEASON_LEADERBOARD_REWARD_REASON),
    },
    seasonPlacements,
    transfers: transfers.map(({ fromClub, toClub, transferredAt }) => ({
      fromClub,
      toClub,
      transferredAt: transferredAt.toISOString(),
    })),
  });

  if (!response.success) {
    // Not rethrown as a ZodError, which the error handler reports as an invalid request (400).
    throw new Error("Invalid public player profile response.", { cause: response.error });
  }

  return response.data;
}

function getPlacementCounts(
  placementCounts: PlayerRewardPlacementCountRow[],
  reason: string
): PublicPlayerProfile["rankingPlacements"]["hour"] {
  return placementCounts
    .filter((placementCount) => placementCount.reason === reason)
    .map(({ placement, timesCount }) => ({ placement, timesCount }));
}
