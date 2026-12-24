import { type SeasonRecordType } from "@/db/schema";
import { env } from "@/env";
import { db } from "@/lib/drizzle";
import {
  buildSeasonLeaderboardRewardProcessedKey,
  buildSeasonRecordRewardProcessedKey,
} from "@/redis/keys/leaderboard";
import { listEndedSeasonsWithAllMatchesFinished } from "@/repositories/seasonRepository";
import { processRewardBatchIfPending } from "@/services/rewardBatch";
import { processSeasonLeaderboardRewards } from "@/services/seasonLeaderboardRewardsService";
import { processSeasonRecordRewards } from "@/services/seasonRecordRewardsService";

const SEASON_REWARD_PROCESSED_TTL_SECONDS = 365 * 24 * 60 * 60; // 1 year
const SEASON_RECORD_TYPES: SeasonRecordType[] = ["hour_goals", "round_goals"];

export async function runSeasonLeaderboardRewardsWorkerOnce(
  currentDate: Date = new Date()
): Promise<void> {
  const endedSeasons = await listEndedSeasonsWithAllMatchesFinished({
    db,
    now: currentDate,
  });

  for (const endedSeason of endedSeasons) {
    await processRewardBatchIfPending({
      processedKey: buildSeasonLeaderboardRewardProcessedKey(endedSeason.id),
      processedTtlSeconds: SEASON_REWARD_PROCESSED_TTL_SECONDS,
      processRewards: () => processSeasonLeaderboardRewards(endedSeason.id),
      isBatchPaid: (result) => result.isPaid,
    });

    for (const seasonRecordType of SEASON_RECORD_TYPES) {
      await processRewardBatchIfPending({
        processedKey: buildSeasonRecordRewardProcessedKey(endedSeason.id, seasonRecordType),
        processedTtlSeconds: SEASON_REWARD_PROCESSED_TTL_SECONDS,
        processRewards: () =>
          processSeasonRecordRewards({
            seasonId: endedSeason.id,
            type: seasonRecordType,
          }),
        isBatchPaid: (result) => result.isPaid,
      });
    }
  }
}

interface StartSeasonLeaderboardRewardsWorkerProps {
  intervalMilliseconds?: number;
}

export function startSeasonLeaderboardRewardsWorker({
  intervalMilliseconds = env.SEASON_LEADERBOARD_REWARD_WORKER_INTERVAL_MS,
}: StartSeasonLeaderboardRewardsWorkerProps = {}) {
  const runTick = async () => {
    try {
      await runSeasonLeaderboardRewardsWorkerOnce();
    } catch (error) {
      console.error("Season leaderboard rewards worker tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startSeasonLeaderboardRewardsWorker();
