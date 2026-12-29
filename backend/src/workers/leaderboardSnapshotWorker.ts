import { env } from "@/env";
import { db } from "@/lib/drizzle";
import { describeErrorForLog } from "@/lib/errorLogging";
import { redisClient } from "@/lib/redis";
import {
  buildHourLeaderboardRewardProcessedKey,
  buildSeasonRecordHourProcessedKey,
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

const HOUR_REWARD_PROCESSED_TTL_SECONDS = 60 * 60 * 2;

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

export async function runLeaderboardSnapshotWorkerOnce() {
  const currentDate = new Date();
  const currentHourKey = toZonedHourKey(currentDate);
  const previousHourKey = toZonedHourKey(new Date(currentDate.getTime() - 60 * 60 * 1000));

  await refreshCurrentHourLeaderboardSnapshot();
  await refreshActiveRoundSnapshots();

  if (previousHourKey !== currentHourKey) {
    // A failing payout must not block the season steps below: it is retried on the next tick.
    try {
      await processRewardBatchIfPending({
        processedKey: buildHourLeaderboardRewardProcessedKey(previousHourKey),
        processedTtlSeconds: HOUR_REWARD_PROCESSED_TTL_SECONDS,
        processRewards: () => processHourLeaderboardRewards(previousHourKey),
      });
    } catch (error) {
      console.error(
        `Hour leaderboard rewards failed hourKey=${previousHourKey}`,
        describeErrorForLog(error)
      );
    }
  }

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
