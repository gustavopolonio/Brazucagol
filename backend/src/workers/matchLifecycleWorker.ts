import { env } from "@/env";
import { db, type Transaction } from "@/lib/drizzle";
import { finalizeRoundMatches } from "@/services/match/finalize";
import { buildRoundLeaderboardRewardProcessedKey } from "@/redis/keys/leaderboard";
import {
  getEarliestInProgressRoundDate,
  getEarliestPendingRoundDate,
  getRoundSeasonContextsByDate,
  listFinishedRoundDates,
  lockMatchesByDate,
  markRoundFinished,
  markRoundInProgress,
} from "@/repositories/matchRepository";
import { lockRoundMatchesForFinalize } from "@/repositories/matchFinalizationRepository";
import {
  buildCupLeaderboardRoundId,
  buildLeagueRoundId,
  checkHourSeasonRecordForHourKey,
  checkRoundSeasonRecordForRoundId,
  listCompletedHourKeys,
} from "@/services/leaderboardService";
import { applyScheduledClubTransfers } from "@/services/clubMembershipTransfer";
import { notifyClubLeadersOfPrizes, type PaidClubPrize } from "@/services/clubPrizesService";
import { processRewardBatchIfPending } from "@/services/rewardBatch";
import { processRoundLeaderboardRewards } from "@/services/roundLeaderboardRewardsService";
import { toZonedHourKey } from "@/utils";

const ROUND_REWARD_PROCESSED_TTL_SECONDS = 7 * 24 * 60 * 60;
const ROUND_REWARD_RETRY_LOOKBACK_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;

type RoundActionResult = {
  roundDate: Date | null;
  matchesCount: number;
};

interface StartDueRoundProps {
  currentTime?: Date;
}

export async function startDueRound({
  currentTime = new Date(),
}: StartDueRoundProps = {}): Promise<RoundActionResult> {
  return db.transaction(async (transaction) => {
    const roundDate = await getEarliestPendingRoundDate({ db: transaction, now: currentTime });

    if (!roundDate) {
      return { roundDate: null, matchesCount: 0 };
    }

    const lockedMatches = await lockMatchesByDate({ db: transaction, roundDate });

    if (lockedMatches.length === 0) {
      return { roundDate, matchesCount: 0 };
    }

    const statuses = new Set(lockedMatches.map((match) => match.status));

    if (statuses.size === 1 && statuses.has("pending")) {
      // Atomic round start: every match is pending, so move the whole round together.
      await markRoundInProgress({ db: transaction, roundDate });
      return { roundDate, matchesCount: lockedMatches.length };
    }

    if (statuses.size === 1 && statuses.has("in_progress")) {
      // Idempotency: another worker already started this round.
      return { roundDate, matchesCount: 0 };
    }

    throw new Error(
      `Refusing to start round ${roundDate.toISOString()} because match statuses are mixed.`
    );
  });
}

interface FinishDueRoundProps {
  currentTime?: Date;
}

type FinishRoundResult = RoundActionResult & {
  paidBonuses: PaidClubPrize[];
};

export async function finishDueRound({
  currentTime = new Date(),
}: FinishDueRoundProps = {}): Promise<FinishRoundResult> {
  return db.transaction(async (transaction) => {
    const roundDate = await getEarliestInProgressRoundDate({ db: transaction, now: currentTime });

    if (!roundDate) {
      return { roundDate: null, matchesCount: 0, paidBonuses: [] };
    }

    const lockedMatches = await lockRoundMatchesForFinalize({ db: transaction, roundDate });

    if (lockedMatches.length === 0) {
      return { roundDate, matchesCount: 0, paidBonuses: [] };
    }

    const statuses = new Set(lockedMatches.map((match) => match.status));

    if (statuses.size === 1 && statuses.has("in_progress")) {
      // Atomic round finish: finalize all matches in the round in the same transaction.
      const paidBonuses = await finalizeRoundMatches({
        db: transaction,
        roundDate,
        lockedMatches,
      });

      await markRoundFinished({ db: transaction, roundDate });

      // Same transaction on purpose: finished matches make the season rewards payable, so the
      // season records must become visible together with them. If this fails, the round is not
      // finished and the next tick retries.
      await checkRoundSeasonRecords({ db: transaction, roundDate });
      await checkFinalHoursSeasonRecords({ db: transaction, roundDate, currentTime });

      return { roundDate, matchesCount: lockedMatches.length, paidBonuses };
    }

    if (statuses.size === 1 && statuses.has("finished")) {
      // Idempotency: another worker already finished this round.
      return { roundDate, matchesCount: 0, paidBonuses: [] };
    }

    throw new Error(
      `Refusing to finish round ${roundDate.toISOString()} because match statuses are mixed.`
    );
  });
}

interface CheckRoundSeasonRecordsProps {
  db: Transaction;
  roundDate: Date;
}

async function checkRoundSeasonRecords({
  db,
  roundDate,
}: CheckRoundSeasonRecordsProps): Promise<void> {
  const roundContexts = await getRoundSeasonContextsByDate({ db, roundDate });

  for (const roundContext of roundContexts) {
    if (roundContext.matchType === "league") {
      if (roundContext.leagueRound === null) {
        continue;
      }

      await checkRoundSeasonRecordForRoundId({
        db,
        seasonId: roundContext.seasonId,
        roundId: buildLeagueRoundId({
          competitionId: roundContext.competitionId,
          leagueRound: roundContext.leagueRound,
        }),
      });

      continue;
    }

    if (roundContext.cupRoundId) {
      await checkRoundSeasonRecordForRoundId({
        db,
        seasonId: roundContext.seasonId,
        roundId: buildCupLeaderboardRoundId({
          competitionId: roundContext.competitionId,
          cupRoundId: roundContext.cupRoundId,
        }),
      });
    }
  }
}

interface CheckFinalHoursSeasonRecordsProps {
  db: Transaction;
  roundDate: Date;
  currentTime: Date;
}

// The snapshot worker only checks an hour while a match is in progress, so it can miss the last
// hours of the round. The current hour is included because goals count until the round is finished.
async function checkFinalHoursSeasonRecords({
  db,
  roundDate,
  currentTime,
}: CheckFinalHoursSeasonRecordsProps): Promise<void> {
  const roundContexts = await getRoundSeasonContextsByDate({ db, roundDate });
  const seasonIds = new Set(roundContexts.map((roundContext) => roundContext.seasonId));
  const hourKeys = [
    ...listCompletedHourKeys({ currentDate: currentTime, startedAt: roundDate }),
    toZonedHourKey(currentTime),
  ];

  for (const seasonId of seasonIds) {
    for (const hourKey of hourKeys) {
      await checkHourSeasonRecordForHourKey({ db, seasonId, hourKey });
    }
  }
}

async function processRoundLeaderboardRewardsForDate(roundDate: Date): Promise<void> {
  const roundContexts = await getRoundSeasonContextsByDate({ db, roundDate });

  for (const roundContext of roundContexts) {
    const roundId =
      roundContext.matchType === "league"
        ? roundContext.leagueRound === null
          ? null
          : buildLeagueRoundId({
              competitionId: roundContext.competitionId,
              leagueRound: roundContext.leagueRound,
            })
        : roundContext.cupRoundId
          ? buildCupLeaderboardRoundId({
              competitionId: roundContext.competitionId,
              cupRoundId: roundContext.cupRoundId,
            })
          : null;

    if (!roundId) {
      continue;
    }

    try {
      await processRewardBatchIfPending({
        processedKey: buildRoundLeaderboardRewardProcessedKey(roundId),
        processedTtlSeconds: ROUND_REWARD_PROCESSED_TTL_SECONDS,
        processRewards: () => processRoundLeaderboardRewards({ roundId }),
      });
    } catch (error) {
      // Retried by retryRoundLeaderboardRewards. It must not block other rounds or the next start.
      console.error(`Round leaderboard rewards failed roundId=${roundId}`, error);
    }
  }
}

interface RetryRoundLeaderboardRewardsProps {
  currentTime?: Date;
}

export async function retryRoundLeaderboardRewards({
  currentTime = new Date(),
}: RetryRoundLeaderboardRewardsProps = {}): Promise<void> {
  const finishedRoundDates = await listFinishedRoundDates({
    db,
    finishedSince: new Date(currentTime.getTime() - ROUND_REWARD_RETRY_LOOKBACK_MILLISECONDS),
  });

  for (const roundDate of finishedRoundDates) {
    await processRoundLeaderboardRewardsForDate(roundDate);
  }
}

export async function runMatchLifecycleWorkerOnce() {
  const finishedRound = await finishDueRound();

  if (finishedRound.roundDate && finishedRound.matchesCount > 0) {
    await notifyClubLeadersOfPrizes(finishedRound.paidBonuses);
    await processRoundLeaderboardRewardsForDate(finishedRound.roundDate);
  }

  // Between rounds: players transferred mid-round join the new club before the next round starts.
  await applyScheduledClubTransfers();

  await startDueRound();
  await retryRoundLeaderboardRewards();
}

interface StartMatchLifecycleWorkerProps {
  intervalMilliseconds?: number;
}

export function startMatchLifecycleWorker({
  intervalMilliseconds = env.MATCH_LIFECYCLE_WORKER_INTERVAL_MS,
}: StartMatchLifecycleWorkerProps = {}) {
  const runTick = async () => {
    // console.log(`[match-worker] tick: ${new Date().toISOString()}`);

    try {
      await runMatchLifecycleWorkerOnce();
    } catch (error) {
      console.error("Match lifecycle worker tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startMatchLifecycleWorker();
