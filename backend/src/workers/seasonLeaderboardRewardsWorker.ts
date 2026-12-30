import { type SeasonRecordType } from "@/db/schema";
import { env } from "@/env";
import { db } from "@/lib/drizzle";
import { describeErrorForLog } from "@/lib/errorLogging";
import { buildCupPrizesProcessedKey, buildLeaguePrizesProcessedKey } from "@/redis/keys/clubPrize";
import {
  buildSeasonLeaderboardRewardProcessedKey,
  buildSeasonRecordRewardProcessedKey,
} from "@/redis/keys/leaderboard";
import { listFinishedCups } from "@/repositories/cupRepository";
import { listEndedSeasonsWithAllMatchesFinished } from "@/repositories/seasonRepository";
import { processCupPrizes, processLeaguePrizes } from "@/services/clubPrizesService";
import { processRewardBatchIfPending } from "@/services/rewardBatch";
import { processSeasonLeaderboardRewards } from "@/services/seasonLeaderboardRewardsService";
import { processSeasonRecordRewards } from "@/services/seasonRecordRewardsService";

const SEASON_REWARD_PROCESSED_TTL_SECONDS = 365 * 24 * 60 * 60; // 1 year
const SEASON_RECORD_TYPES: SeasonRecordType[] = ["hour_goals", "round_goals"];

async function processSeasonRewardsIfPending(seasonId: string): Promise<void> {
  await processRewardBatchIfPending({
    processedKey: buildSeasonLeaderboardRewardProcessedKey(seasonId),
    processedTtlSeconds: SEASON_REWARD_PROCESSED_TTL_SECONDS,
    processRewards: () => processSeasonLeaderboardRewards(seasonId),
    isBatchPaid: (result) => result.isPaid,
  });

  for (const seasonRecordType of SEASON_RECORD_TYPES) {
    await processRewardBatchIfPending({
      processedKey: buildSeasonRecordRewardProcessedKey(seasonId, seasonRecordType),
      processedTtlSeconds: SEASON_REWARD_PROCESSED_TTL_SECONDS,
      processRewards: () => processSeasonRecordRewards({ seasonId, type: seasonRecordType }),
      isBatchPaid: (result) => result.isPaid,
    });
  }
}

// One failing season must not block the others: it is retried on the next tick.
export async function runSeasonLeaderboardRewardsWorkerOnce(
  currentDate: Date = new Date()
): Promise<void> {
  const endedSeasons = await listEndedSeasonsWithAllMatchesFinished({
    db,
    now: currentDate,
  });

  for (const endedSeason of endedSeasons) {
    try {
      await processSeasonRewardsIfPending(endedSeason.id);
    } catch (error) {
      console.error(
        `Season leaderboard rewards failed seasonId=${endedSeason.id}`,
        describeErrorForLog(error)
      );
    }
  }
}

// A cup is paid as soon as its final and third-place match are finished, the league only when the
// whole season is over. One failing season or cup must not block the others: it is retried on the
// next tick.
export async function runClubPrizesOnce(currentDate: Date = new Date()): Promise<void> {
  for (const finishedCup of await listFinishedCups({ db })) {
    try {
      await processRewardBatchIfPending({
        processedKey: buildCupPrizesProcessedKey(finishedCup.competitionId),
        processedTtlSeconds: SEASON_REWARD_PROCESSED_TTL_SECONDS,
        processRewards: () => processCupPrizes(finishedCup),
        isBatchPaid: (result) => result.isPaid,
      });
    } catch (error) {
      console.error(`Cup prizes failed competitionId=${finishedCup.competitionId}`, error);
    }
  }

  const endedSeasons = await listEndedSeasonsWithAllMatchesFinished({ db, now: currentDate });

  for (const endedSeason of endedSeasons) {
    try {
      await processRewardBatchIfPending({
        processedKey: buildLeaguePrizesProcessedKey(endedSeason.id),
        processedTtlSeconds: SEASON_REWARD_PROCESSED_TTL_SECONDS,
        processRewards: () => processLeaguePrizes(endedSeason.id),
        isBatchPaid: (result) => result.isPaid,
      });
    } catch (error) {
      console.error(`League prizes failed seasonId=${endedSeason.id}`, error);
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

    try {
      await runClubPrizesOnce();
    } catch (error) {
      console.error("Club prizes tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startSeasonLeaderboardRewardsWorker();
