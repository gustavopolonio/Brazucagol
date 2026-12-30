import { env } from "@/env";
import { db } from "@/lib/drizzle";
import { describeErrorForLog } from "@/lib/errorLogging";
import { redisClient } from "@/lib/redis";
import {
  buildHourLeaderboardRewardProcessedKey,
  buildSeasonRecordHourProcessedKey,
  HOUR_LEADERBOARD_REWARD_LAST_CHECKED_KEY,
} from "@/redis/keys/leaderboard";
import {
  getInProgressCupRound,
  getInProgressLeagueRound,
  getInProgressSeasonId,
} from "@/repositories/matchRepository";
import { getSeasonStartsAtById } from "@/repositories/seasonRepository";
import {
  buildCupLeaderboardRoundId,
  buildLeagueRoundId,
  checkHourSeasonRecordForHourKey,
  listCompletedHourKeys,
  refreshCurrentHourLeaderboardSnapshot,
  refreshRoundLeaderboardSnapshot,
  refreshSeasonLeaderboardSnapshot,
} from "@/services/leaderboardService";
import { processHourLeaderboardRewards } from "@/services/hourLeaderboardRewardsService";
import { processRewardBatchIfPending } from "@/services/rewardBatch";
import { toZonedHourKey } from "@/utils";

const HOUR_IN_SECONDS = 60 * 60;

// Whole hours, so the key lasts until its hour leaves the list of listCompletedHourKeys.
const HOUR_REWARD_PROCESSED_TTL_SECONDS =
  Math.ceil(env.HOUR_LEADERBOARD_TTL_SECONDS / HOUR_IN_SECONDS) * HOUR_IN_SECONDS;

async function refreshActiveRoundSnapshots(): Promise<void> {
  const leagueRound = await getInProgressLeagueRound({ db });

  if (leagueRound) {
    // League round
    const roundId = buildLeagueRoundId({
      competitionId: leagueRound.competitionId,
      leagueRound: leagueRound.leagueRound,
    });

    await refreshRoundLeaderboardSnapshot({ roundId });

    return;
  }

  const cupRound = await getInProgressCupRound({ db });

  if (!cupRound) {
    return;
  }

  // Cup round
  const roundId = buildCupLeaderboardRoundId({
    competitionId: cupRound.competitionId,
    cupRoundId: cupRound.cupRoundId,
  });

  await refreshRoundLeaderboardSnapshot({ roundId });
}

interface CheckCompletedHourSeasonRecordsProps {
  seasonId: string;
  currentDate: Date;
}

async function checkCompletedHourSeasonRecords({
  seasonId,
  currentDate,
}: CheckCompletedHourSeasonRecordsProps): Promise<void> {
  const season = await getSeasonStartsAtById({ db, seasonId });
  const hourKeys = listCompletedHourKeys({ currentDate, startedAt: season?.startsAt ?? null });

  for (const hourKey of hourKeys) {
    try {
      const processedKey = buildSeasonRecordHourProcessedKey(hourKey);
      const isAlreadyProcessed = await redisClient.exists(processedKey);

      if (isAlreadyProcessed) {
        continue;
      }

      await db.transaction((transaction) =>
        checkHourSeasonRecordForHourKey({ db: transaction, seasonId, hourKey })
      );

      // Written only after the check succeeds, so a failed hour is checked again on the next tick.
      await redisClient.set(processedKey, "1", "EX", env.HOUR_LEADERBOARD_TTL_SECONDS);
    } catch (error) {
      console.error(
        `Hour season record check failed seasonId=${seasonId} hourKey=${hourKey}`,
        error
      );
    }
  }
}

async function processHourRewardsIfPending(hourKey: string): Promise<void> {
  const processedKey = buildHourLeaderboardRewardProcessedKey(hourKey);

  await processRewardBatchIfPending({
    processedKey,
    processedTtlSeconds: HOUR_REWARD_PROCESSED_TTL_SECONDS,
    processRewards: async () => {
      const { hasRanking } = await processHourLeaderboardRewards(hourKey);

      if (hasRanking) {
        return;
      }

      // NX: only one of the workers running at the same time logs the hour.
      const isFirstToSkip = await redisClient.set(
        processedKey,
        "1",
        "EX",
        HOUR_REWARD_PROCESSED_TTL_SECONDS,
        "NX"
      );

      if (isFirstToSkip) {
        console.warn(
          `[leaderboard_reward] skipped hour without ranking (expired or no goals) hourKey=${hourKey}`
        );
      }
    },
  });
}

interface LogExpiredHoursProps {
  currentHourKey: string;
  oldestPayableHourKey: string;
}

// The hours that ended since the last check and are too old to have a ranking. Hour keys (YYYYMMDDHH)
// sort by time. GET returns the replaced value, so only one worker sees the old one and logs.
async function logExpiredHours({
  currentHourKey,
  oldestPayableHourKey,
}: LogExpiredHoursProps): Promise<void> {
  const lastCheckedHourKey = await redisClient.set(
    HOUR_LEADERBOARD_REWARD_LAST_CHECKED_KEY,
    currentHourKey,
    "GET"
  );

  if (lastCheckedHourKey && lastCheckedHourKey < oldestPayableHourKey) {
    console.warn(
      `[leaderboard_reward] skipped hours with expired ranking fromHourKey=${lastCheckedHourKey} beforeHourKey=${oldestPayableHourKey}`
    );
  }
}

// Pays the previous hour and, after the worker was stopped, every older hour whose ranking is still in
// Redis, oldest first.
async function processCompletedHourRewards(currentDate: Date): Promise<void> {
  const hourKeys = listCompletedHourKeys({ currentDate, startedAt: null });

  for (const hourKey of hourKeys) {
    // A failing payout must not block the other hours or the season steps: it is retried on the next tick.
    try {
      await processHourRewardsIfPending(hourKey);
    } catch (error) {
      console.error(
        `Hour leaderboard rewards failed hourKey=${hourKey}`,
        describeErrorForLog(error)
      );
    }
  }

  try {
    await logExpiredHours({
      currentHourKey: toZonedHourKey(currentDate),
      oldestPayableHourKey: hourKeys[0],
    });
  } catch (error) {
    console.error("Expired hours check failed", describeErrorForLog(error));
  }
}

export async function runLeaderboardSnapshotWorkerOnce() {
  const currentDate = new Date();

  await refreshCurrentHourLeaderboardSnapshot();
  await refreshActiveRoundSnapshots();
  await processCompletedHourRewards(currentDate);

  const seasonId = await getInProgressSeasonId({ db });

  if (seasonId) {
    await refreshSeasonLeaderboardSnapshot({ seasonId });
    await checkCompletedHourSeasonRecords({ seasonId, currentDate });
  }
}

interface StartLeaderboardSnapshotWorkerProps {
  intervalMilliseconds?: number;
}

export function startLeaderboardSnapshotWorker({
  intervalMilliseconds = env.LEADERBOARD_SNAPSHOT_INTERVAL_MS,
}: StartLeaderboardSnapshotWorkerProps = {}) {
  const runTick = async () => {
    try {
      await runLeaderboardSnapshotWorkerOnce();
    } catch (error) {
      console.error("Leaderboard snapshot worker tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startLeaderboardSnapshotWorker();
