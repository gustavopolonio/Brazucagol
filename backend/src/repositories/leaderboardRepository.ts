import { and, eq, inArray, isNull } from "drizzle-orm";
import { clubMembers, clubs, players } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import {
  buildHourlyLeaderboardKey,
  buildLeaderboardCacheRoundKey,
  LEADERBOARD_CACHE_HOUR_KEY,
  LEADERBOARD_CACHE_KEY_PATTERN,
  LEADERBOARD_CACHE_SEASON_KEY,
} from "@/redis/keys/leaderboard";
import { LeaderboardSnapshot } from "@/types/leaderboard.types";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type LeaderboardPlayerRow = {
  playerId: string;
  playerName: string;
  clubId: string | null;
  clubName: string | null;
  clubLogoUrl: string | null;
};

interface ListLeaderboardPlayersByIdsProps {
  db: Transaction | DbClient;
  playerIds: string[];
}

export async function listLeaderboardPlayersByIds({
  db,
  playerIds,
}: ListLeaderboardPlayersByIdsProps): Promise<LeaderboardPlayerRow[]> {
  return db
    .select({
      playerId: players.id,
      playerName: players.name,
      clubId: clubs.id,
      clubName: clubs.name,
      clubLogoUrl: clubs.logoUrl,
    })
    .from(players)
    .leftJoin(clubMembers, and(eq(clubMembers.playerId, players.id), isNull(clubMembers.leftAt)))
    .leftJoin(clubs, and(eq(clubMembers.clubId, clubs.id), isNull(clubs.deletedAt)))
    .where(and(inArray(players.id, playerIds), isNull(players.deletedAt)));
}

async function loadCachedLeaderboard(cacheKey: string): Promise<LeaderboardSnapshot | null> {
  try {
    const cachedValue = await redisClient.get(cacheKey);

    if (!cachedValue) {
      return null;
    }

    return JSON.parse(cachedValue) as LeaderboardSnapshot;
  } catch (error) {
    console.error(`Failed to read cached leaderboard ${cacheKey}`, error);
    return null;
  }
}

export async function getCachedHourLeaderboard(): Promise<LeaderboardSnapshot | null> {
  return loadCachedLeaderboard(LEADERBOARD_CACHE_HOUR_KEY);
}

export async function getCachedSeasonLeaderboard(): Promise<LeaderboardSnapshot | null> {
  return loadCachedLeaderboard(LEADERBOARD_CACHE_SEASON_KEY);
}

export async function getCachedRoundLeaderboard(
  roundId: string
): Promise<LeaderboardSnapshot | null> {
  const cacheKey = buildLeaderboardCacheRoundKey(roundId);
  return loadCachedLeaderboard(cacheKey);
}

export async function deleteCachedSeasonLeaderboard(): Promise<void> {
  await redisClient.del(LEADERBOARD_CACHE_SEASON_KEY);
}

/**
 * The snapshots have the names of the players, and the ones of finished rounds never expire. The worker
 * creates again the ones in progress.
 */
export async function deleteCachedLeaderboardsWithPlayer(playerId: string): Promise<void> {
  let cursor = "0";

  do {
    const [nextCursor, cacheKeys] = await redisClient.scan(
      cursor,
      "MATCH",
      LEADERBOARD_CACHE_KEY_PATTERN,
      "COUNT",
      1000
    );

    for (const cacheKey of cacheKeys) {
      const snapshot = await loadCachedLeaderboard(cacheKey);

      if (snapshot?.some((entry) => entry.playerId === playerId)) {
        await redisClient.del(cacheKey);
      }
    }

    cursor = nextCursor;
  } while (cursor !== "0");
}

interface GetPlayerHourGoalsProps {
  playerId: string;
  hourKey: string;
}

export async function getPlayerHourGoals({
  playerId,
  hourKey,
}: GetPlayerHourGoalsProps): Promise<number> {
  return Number((await redisClient.zscore(buildHourlyLeaderboardKey(hourKey), playerId)) ?? 0);
}
