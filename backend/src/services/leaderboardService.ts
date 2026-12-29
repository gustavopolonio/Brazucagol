import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import { env } from "@/env";
import { db, type Transaction } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import {
  buildHourlyLeaderboardKey,
  buildLeaderboardCacheRoundKey,
  buildRoundLeaderboardKey,
  buildSeasonLeaderboardKey,
  LEADERBOARD_CACHE_HOUR_KEY,
  LEADERBOARD_CACHE_SEASON_KEY,
} from "@/redis/keys/leaderboard";
import {
  getCachedHourLeaderboard,
  getCachedRoundLeaderboard,
  getCachedSeasonLeaderboard,
  listLeaderboardPlayersByIds,
} from "@/repositories/leaderboardRepository";
import { getMatchCompetitionContextById } from "@/repositories/matchRepository";
import {
  checkAndUpdateHourSeasonRecord,
  checkAndUpdateRoundSeasonRecord,
} from "@/services/seasonRecordsService";
import { LeaderboardEntry, LeaderboardSnapshot } from "@/types/leaderboard.types";
import { toZonedHourKey } from "@/utils";

const HOUR_IN_MILLISECONDS = 60 * 60 * 1000;

interface UpdateLeaderboardsOnGoalProps {
  playerId: string;
  seasonId: string;
  roundId: string | null;
}

export function buildLeagueRoundId({
  competitionId,
  leagueRound,
}: {
  competitionId: string;
  leagueRound: number;
}) {
  return `${competitionId}:${leagueRound}`;
}

// The competition is part of the id because cup_rounds is a lookup table shared by every cup: the
// cup round id alone would mix the goals of two cups at the same stage.
export function buildCupLeaderboardRoundId({
  competitionId,
  cupRoundId,
}: {
  competitionId: string;
  cupRoundId: string;
}) {
  return `${competitionId}:${cupRoundId}`;
}

export async function updateLeaderboardsOnGoal({
  playerId,
  seasonId,
  roundId,
}: UpdateLeaderboardsOnGoalProps): Promise<void> {
  const hourKey = toZonedHourKey(new Date());
  const hourLeaderboardKey = buildHourlyLeaderboardKey(hourKey);
  const seasonLeaderboardKey = buildSeasonLeaderboardKey(seasonId);
  const roundLeaderboardKey = buildRoundLeaderboardKey(roundId);

  try {
    const pipeline = redisClient
      .multi()
      .zincrby(hourLeaderboardKey, 1, playerId)
      .expire(hourLeaderboardKey, env.HOUR_LEADERBOARD_TTL_SECONDS)
      .zincrby(roundLeaderboardKey, 1, playerId)
      .expire(roundLeaderboardKey, env.ROUND_LEADERBOARD_TTL_SECONDS)
      .zincrby(seasonLeaderboardKey, 1, playerId);

    await pipeline.exec();
  } catch (error) {
    console.error("Failed to update leaderboards after goal", error);
  }
}

interface RefreshLeaderboardSnapshotProps {
  leaderboardKey: string;
  cacheKey: string;
}

function buildLeaderboardEntriesFromZset(rawEntries: string[]): LeaderboardEntry[] {
  const leaderboardEntries: LeaderboardEntry[] = [];

  for (let index = 0; index < rawEntries.length; index += 2) {
    const playerId = rawEntries[index];
    const scoreValue = rawEntries[index + 1];

    if (!playerId || scoreValue === null) continue;

    const goals = Number(scoreValue);

    if (!Number.isFinite(goals)) continue;

    leaderboardEntries.push({ playerId, goals });
  }

  return leaderboardEntries;
}

async function addPlayersToLeaderboardEntries(
  leaderboardEntries: LeaderboardEntry[]
): Promise<Required<LeaderboardEntry>[]> {
  if (leaderboardEntries.length === 0) {
    return [];
  }

  const leaderboardPlayers = await listLeaderboardPlayersByIds({
    db,
    playerIds: leaderboardEntries.map((entry) => entry.playerId),
  });
  const leaderboardPlayerById = new Map(
    leaderboardPlayers.map((leaderboardPlayer) => [leaderboardPlayer.playerId, leaderboardPlayer])
  );

  return leaderboardEntries.map(({ playerId, goals }) => {
    // Missing when the player was deleted: the entry stays, so the ranking keeps its order
    const leaderboardPlayer = leaderboardPlayerById.get(playerId);

    return {
      playerId,
      goals,
      playerName: leaderboardPlayer?.playerName ?? DELETED_PLAYER_NAME,
      clubId: leaderboardPlayer?.clubId ?? null,
      clubName: leaderboardPlayer?.clubName ?? null,
      clubLogoUrl: leaderboardPlayer?.clubLogoUrl ?? null,
    };
  });
}

async function buildRecordLeadersSnapshot(
  leaderboardKey: string,
  leaderboardSnapshot: LeaderboardSnapshot | null
): Promise<LeaderboardSnapshot | null> {
  if (!leaderboardSnapshot || leaderboardSnapshot.length === 0) {
    return null;
  }

  let topScore = Number.NEGATIVE_INFINITY;

  for (const entry of leaderboardSnapshot) {
    if (!Number.isFinite(entry.goals)) continue;
    if (entry.goals > topScore) {
      topScore = entry.goals;
    }
  }

  if (!Number.isFinite(topScore)) {
    return null;
  }

  const playerIds = await redisClient.zrangebyscore(leaderboardKey, topScore, topScore);

  if (playerIds.length === 0) {
    return null;
  }

  return playerIds.map((playerId) => ({
    playerId,
    goals: topScore,
  }));
}

// Redis errors are thrown, not turned into an empty leaderboard: a season record check that could
// not read the goals must fail instead of counting as done.
async function getLeaderboardSnapshotForKey(leaderboardKey: string): Promise<LeaderboardSnapshot> {
  const rawEntries = await redisClient.zrevrange(leaderboardKey, 0, 9, "WITHSCORES");
  return buildLeaderboardEntriesFromZset(rawEntries);
}

export async function refreshLeaderboardSnapshot({
  leaderboardKey,
  cacheKey,
}: RefreshLeaderboardSnapshotProps): Promise<LeaderboardSnapshot | null> {
  try {
    const rawEntries = await redisClient.zrevrange(leaderboardKey, 0, 9, "WITHSCORES");
    const snapshot: LeaderboardSnapshot = await addPlayersToLeaderboardEntries(
      buildLeaderboardEntriesFromZset(rawEntries)
    );

    await redisClient.set(cacheKey, JSON.stringify(snapshot));
    return snapshot;
  } catch (error) {
    console.error(`Failed to refresh leaderboard snapshot for ${cacheKey}`, error);
    return null;
  }
}

interface UpdateLeaderboardsForMatchGoalProps {
  playerId: string;
  matchId: string;
}

export async function updateLeaderboardsForMatchGoal({
  playerId,
  matchId,
}: UpdateLeaderboardsForMatchGoalProps): Promise<void> {
  try {
    const matchCompetitionContext = await getMatchCompetitionContextById({ db, matchId });

    if (!matchCompetitionContext?.seasonId) {
      console.error(`Leaderboard update skipped for match ${matchId}: missing season.`);
      return;
    }

    const roundId =
      matchCompetitionContext.matchType === "league"
        ? buildLeagueRoundId({
            competitionId: matchCompetitionContext.competitionId,
            leagueRound: matchCompetitionContext.leagueRound,
          })
        : matchCompetitionContext.cupRoundId
          ? buildCupLeaderboardRoundId({
              competitionId: matchCompetitionContext.competitionId,
              cupRoundId: matchCompetitionContext.cupRoundId,
            })
          : null;

    await updateLeaderboardsOnGoal({
      playerId,
      seasonId: matchCompetitionContext.seasonId,
      roundId,
    });
  } catch (error) {
    console.error(`Failed to update leaderboards for match ${matchId}`, error);
  }
}

export async function refreshCurrentHourLeaderboardSnapshot(): Promise<void> {
  const hourKey = toZonedHourKey(new Date());
  const hourLeaderboardKey = buildHourlyLeaderboardKey(hourKey);

  await refreshLeaderboardSnapshot({
    leaderboardKey: hourLeaderboardKey,
    cacheKey: LEADERBOARD_CACHE_HOUR_KEY,
  });
}

interface RefreshSeasonLeaderboardSnapshotProps {
  seasonId: string;
}

export async function refreshSeasonLeaderboardSnapshot({
  seasonId,
}: RefreshSeasonLeaderboardSnapshotProps): Promise<void> {
  const seasonLeaderboardKey = buildSeasonLeaderboardKey(seasonId);

  await refreshLeaderboardSnapshot({
    leaderboardKey: seasonLeaderboardKey,
    cacheKey: LEADERBOARD_CACHE_SEASON_KEY,
  });
}

interface RefreshRoundLeaderboardSnapshotProps {
  roundId: string;
}

export async function refreshRoundLeaderboardSnapshot({
  roundId,
}: RefreshRoundLeaderboardSnapshotProps): Promise<void> {
  const roundLeaderboardKey = buildRoundLeaderboardKey(roundId);
  const roundCacheKey = buildLeaderboardCacheRoundKey(roundId);

  await refreshLeaderboardSnapshot({
    leaderboardKey: roundLeaderboardKey,
    cacheKey: roundCacheKey,
  });
}

interface ListCompletedHourKeysProps {
  currentDate: Date;
  startedAt: Date | null;
}

// Completed hours, oldest first, whose leaderboard may still be in Redis (it expires
// HOUR_LEADERBOARD_TTL_SECONDS after the last goal of the hour). Hours that ended before startedAt
// are left out because their goals belong to an earlier round or season.
export function listCompletedHourKeys({
  currentDate,
  startedAt,
}: ListCompletedHourKeysProps): string[] {
  const currentHourKey = toZonedHourKey(currentDate);
  const currentHourStart =
    Math.floor(currentDate.getTime() / HOUR_IN_MILLISECONDS) * HOUR_IN_MILLISECONDS;
  const hoursToLookBack = Math.ceil(
    (env.HOUR_LEADERBOARD_TTL_SECONDS * 1000) / HOUR_IN_MILLISECONDS
  );
  const hourKeys: string[] = [];

  for (let hoursAgo = hoursToLookBack; hoursAgo >= 1; hoursAgo -= 1) {
    const hourStart = currentHourStart - hoursAgo * HOUR_IN_MILLISECONDS;
    const hourEnd = hourStart + HOUR_IN_MILLISECONDS;

    if (startedAt && hourEnd <= startedAt.getTime()) {
      continue;
    }

    const hourKey = toZonedHourKey(new Date(hourStart));

    if (hourKey !== currentHourKey) {
      hourKeys.push(hourKey);
    }
  }

  return hourKeys;
}

interface CheckHourSeasonRecordForHourKeyProps {
  db: Transaction;
  seasonId: string;
  hourKey: string;
}

export async function checkHourSeasonRecordForHourKey({
  db,
  seasonId,
  hourKey,
}: CheckHourSeasonRecordForHourKeyProps): Promise<void> {
  const hourLeaderboardKey = buildHourlyLeaderboardKey(hourKey);
  const snapshot = await getLeaderboardSnapshotForKey(hourLeaderboardKey);
  const leadersSnapshot = await buildRecordLeadersSnapshot(hourLeaderboardKey, snapshot);

  await checkAndUpdateHourSeasonRecord({
    db,
    seasonId,
    leaderboardSnapshot: leadersSnapshot,
  });
}

interface CheckRoundSeasonRecordForRoundIdProps {
  db: Transaction;
  seasonId: string;
  roundId: string;
}

export async function checkRoundSeasonRecordForRoundId({
  db,
  seasonId,
  roundId,
}: CheckRoundSeasonRecordForRoundIdProps): Promise<void> {
  const roundLeaderboardKey = buildRoundLeaderboardKey(roundId);
  const snapshot = await getLeaderboardSnapshotForKey(roundLeaderboardKey);
  const leadersSnapshot = await buildRecordLeadersSnapshot(roundLeaderboardKey, snapshot);

  await checkAndUpdateRoundSeasonRecord({
    db,
    seasonId,
    leaderboardSnapshot: leadersSnapshot,
  });
}

export async function getCurrentHourLeaderboardSnapshot(): Promise<LeaderboardSnapshot | null> {
  return getCachedHourLeaderboard();
}

export async function getCurrentSeasonLeaderboardSnapshot(): Promise<LeaderboardSnapshot | null> {
  return getCachedSeasonLeaderboard();
}

export async function getRoundLeaderboardSnapshot(
  roundId: string
): Promise<LeaderboardSnapshot | null> {
  return getCachedRoundLeaderboard(roundId);
}
