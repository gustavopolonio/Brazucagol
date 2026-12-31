import { getCupRules } from "@/config/cupRules";
import { CLUBS_MOVED_PER_BOUNDARY } from "@/config/league";
import { seasonRecordTypeEnum, type NewClubDivisionMovement } from "@/db/schema";
import { type Transaction } from "@/lib/drizzle";
import { runPreviewableTransaction } from "@/lib/previewTransaction";
import { createClubDivisionMovements } from "@/repositories/clubDivisionMovementsRepository";
import { listActiveClubs } from "@/repositories/clubRepository";
import { deleteCachedSeasonLeaderboard } from "@/repositories/leaderboardRepository";
import { listLeagueFinalStandings } from "@/repositories/leagueStandingsRepository";
import { hasRewardPayout } from "@/repositories/rewardPayoutsRepository";
import { listSeasonRecordHoldersByRecordId } from "@/repositories/seasonRecordHoldersRepository";
import { getSeasonRecord } from "@/repositories/seasonRecordsRepository";
import {
  getSeasonByNameOrStartedAfter,
  getSeasonByPreviousSeasonId,
  getSeasonCompetitionsBySeasonId,
  getSeasonForUpdate,
  getSeasonMatchesProgress,
  lockSeasonsCalendar,
} from "@/repositories/seasonRepository";
import { areSeasonClubPrizesPaid } from "@/services/clubPrizesService";
import { bootstrapCup } from "@/services/cup";
import {
  assertValidDivisionClubIds,
  bootstrapLeague,
  LEAGUE_DIVISION_LETTERS,
} from "@/services/league";
import { createSeason, getNextSeasonName } from "@/services/season";
import { scheduleSeasonMatches } from "@/services/season/schedule";
import { SeasonAdministrationError } from "@/services/seasonAdministrationError";
import { addDaysKeepingRoundStart, toRoundStartDate } from "@/utils";

export type SeasonRolloverNotReadyReason =
  | "season_not_ended"
  | "season_without_matches"
  | "matches_not_finished"
  | "rewards_not_paid"
  | "later_season_exists";

export type RolloverSeasonResult =
  | { status: "created"; seasonId: string; seasonName: string; startsAt: Date; endsAt: Date }
  | { status: "already_rolled_over"; seasonId: string }
  | { status: "not_ready"; reason: SeasonRolloverNotReadyReason };

interface AreSeasonRewardsPaidProps {
  db: Transaction;
  seasonId: string;
  hasGoals: boolean;
}

// A reward batch with nobody to reward never gets a reward_payouts row, so it counts as done. The
// period keys are the ones written by the season reward services.
async function areSeasonRewardsPaid({
  db,
  seasonId,
  hasGoals,
}: AreSeasonRewardsPaidProps): Promise<boolean> {
  if (
    hasGoals &&
    !(await hasRewardPayout({ db, type: "season_leaderboard", periodKey: seasonId }))
  ) {
    return false;
  }

  for (const recordType of seasonRecordTypeEnum.enumValues) {
    const seasonRecord = await getSeasonRecord({ db, seasonId, type: recordType });

    if (!seasonRecord) {
      continue;
    }

    const recordHolders = await listSeasonRecordHoldersByRecordId({
      db,
      recordId: seasonRecord.id,
    });

    if (recordHolders.length === 0) {
      continue;
    }

    const isRecordPaid = await hasRewardPayout({
      db,
      type: "season_record",
      periodKey: `${seasonId}:${recordType}`,
    });

    if (!isRecordPaid) {
      return false;
    }
  }

  return areSeasonClubPrizesPaid({ db, seasonId });
}

interface GetFinalDivisionClubIdsProps {
  db: Transaction;
  seasonId: string;
}

// One list per division, best division first and best club first.
async function getFinalDivisionClubIds({
  db,
  seasonId,
}: GetFinalDivisionClubIdsProps): Promise<string[][]> {
  const seasonCompetitions = await getSeasonCompetitionsBySeasonId({ db, seasonId });
  const leagues = seasonCompetitions.filter((competition) => competition.type === "league");

  if (leagues.length !== 1) {
    throw new SeasonAdministrationError(
      "season_without_single_league",
      `Season ${seasonId} needs exactly 1 league, got ${leagues.length}.`
    );
  }

  const finalStandings = await listLeagueFinalStandings({
    db,
    competitionId: leagues[0].id,
  });

  const divisionClubIds = LEAGUE_DIVISION_LETTERS.map((_, index) =>
    finalStandings
      .filter((standing) => standing.divisionNumber === index + 1)
      .map((standing) => standing.clubId)
  );

  assertValidDivisionClubIds(divisionClubIds);

  return divisionClubIds;
}

// The top clubs of each division swap places with the bottom clubs of the division above.
function buildNextSeasonDivisions(finalDivisionClubIds: string[][]) {
  const lastDivisionIndex = finalDivisionClubIds.length - 1;
  const nextDivisionClubIds: string[][] = finalDivisionClubIds.map(() => []);
  const movements: Omit<NewClubDivisionMovement, "seasonId">[] = [];

  finalDivisionClubIds.forEach((clubIds, divisionIndex) => {
    clubIds.forEach((clubId, clubIndex) => {
      const isPromoted = divisionIndex > 0 && clubIndex < CLUBS_MOVED_PER_BOUNDARY;
      const isRelegated =
        divisionIndex < lastDivisionIndex && clubIndex >= clubIds.length - CLUBS_MOVED_PER_BOUNDARY;

      if (!isPromoted && !isRelegated) {
        nextDivisionClubIds[divisionIndex].push(clubId);
        return;
      }

      const nextDivisionIndex = isPromoted ? divisionIndex - 1 : divisionIndex + 1;

      nextDivisionClubIds[nextDivisionIndex].push(clubId);
      movements.push({
        clubId,
        type: isPromoted ? "promoted" : "relegated",
        fromDivisionNumber: divisionIndex + 1,
        toDivisionNumber: nextDivisionIndex + 1,
        finalPosition: clubIndex + 1,
      });
    });
  });

  return { nextDivisionClubIds, movements };
}

interface RepeatCupsProps {
  db: Transaction;
  previousSeasonId: string;
  nextSeasonId: string;
}

// Copies the cups that the admin wants again, with a new draw of all the active clubs.
async function repeatCups({ db, previousSeasonId, nextSeasonId }: RepeatCupsProps): Promise<void> {
  const previousCompetitions = await getSeasonCompetitionsBySeasonId({
    db,
    seasonId: previousSeasonId,
  });
  const activeClubs = await listActiveClubs({ db });

  for (const { type, name, cupRules: storedCupRules } of previousCompetitions) {
    if (type !== "cup") {
      continue;
    }

    const cupRules = getCupRules({ cupName: name, cupRules: storedCupRules });

    if (cupRules.repeatInNextSeason) {
      await bootstrapCup({
        db,
        seasonId: nextSeasonId,
        cupName: name,
        cupRules,
        clubIds: activeClubs.map((club) => club.id),
      });
    }
  }
}

interface GetNextSeasonStartProps {
  previousSeasonEndsAt: Date;
  nextSeasonDelayDays: number;
  currentDate: Date;
}

// First round start after both the previous season end and now, pushed forward by the extra days
// without rounds chosen by the admin. Rounds dated in the past would be started and finished right
// away by the lifecycle worker, without being played.
function getNextSeasonStart({
  previousSeasonEndsAt,
  nextSeasonDelayDays,
  currentDate,
}: GetNextSeasonStartProps): Date {
  const earliestDate = new Date(Math.max(previousSeasonEndsAt.getTime(), currentDate.getTime()));
  const roundStart = toRoundStartDate(earliestDate);

  const nextRoundStart =
    roundStart > earliestDate
      ? roundStart
      : addDaysKeepingRoundStart({ date: earliestDate, daysToAdd: 1 });

  return addDaysKeepingRoundStart({ date: nextRoundStart, daysToAdd: nextSeasonDelayDays });
}

interface RolloverSeasonOptions {
  currentDate?: Date;
  dryRun?: boolean; // The result is the same, but nothing is saved: the season id does not exist
}

// Creates the season that follows previousSeasonId. Concurrent calls wait on the season row lock and
// then find the season created by the first one.
export async function rolloverSeason(
  previousSeasonId: string,
  { currentDate = new Date(), dryRun = false }: RolloverSeasonOptions = {}
): Promise<RolloverSeasonResult> {
  const run = async (transaction: Transaction): Promise<RolloverSeasonResult> => {
    await lockSeasonsCalendar({ db: transaction });

    const previousSeason = await getSeasonForUpdate({
      db: transaction,
      seasonId: previousSeasonId,
    });

    if (!previousSeason) {
      throw new SeasonAdministrationError(
        "season_not_found",
        `Season not found. Season id: ${previousSeasonId}`
      );
    }

    const existingNextSeason = await getSeasonByPreviousSeasonId({
      db: transaction,
      previousSeasonId,
    });

    if (existingNextSeason) {
      return { status: "already_rolled_over", seasonId: existingNextSeason.id };
    }

    if (!previousSeason.endsAt || previousSeason.endsAt > currentDate) {
      return { status: "not_ready", reason: "season_not_ended" };
    }

    const matchesProgress = await getSeasonMatchesProgress({
      db: transaction,
      seasonId: previousSeasonId,
    });

    if (matchesProgress.totalMatches === 0) {
      return { status: "not_ready", reason: "season_without_matches" };
    }

    if (matchesProgress.unfinishedMatches > 0) {
      return { status: "not_ready", reason: "matches_not_finished" };
    }

    const areRewardsPaid = await areSeasonRewardsPaid({
      db: transaction,
      seasonId: previousSeasonId,
      hasGoals: matchesProgress.totalGoals > 0,
    });

    if (!areRewardsPaid) {
      return { status: "not_ready", reason: "rewards_not_paid" };
    }

    const nextSeasonName = getNextSeasonName(previousSeason.name);
    const laterSeason = await getSeasonByNameOrStartedAfter({
      db: transaction,
      seasonName: nextSeasonName,
      startedAfter: previousSeason.startsAt,
    });

    if (laterSeason) {
      return { status: "not_ready", reason: "later_season_exists" };
    }

    const finalDivisionClubIds = await getFinalDivisionClubIds({
      db: transaction,
      seasonId: previousSeasonId,
    });
    const { nextDivisionClubIds, movements } = buildNextSeasonDivisions(finalDivisionClubIds);

    const nextSeason = await createSeason(nextSeasonName, { db: transaction, previousSeasonId });

    await createClubDivisionMovements({
      db: transaction,
      movements: movements.map((movement) => ({ ...movement, seasonId: previousSeasonId })),
    });

    await bootstrapLeague({
      db: transaction,
      seasonId: nextSeason.id,
      divisionClubIds: nextDivisionClubIds,
    });

    await repeatCups({ db: transaction, previousSeasonId, nextSeasonId: nextSeason.id });

    const nextSeasonStartsAt = getNextSeasonStart({
      previousSeasonEndsAt: previousSeason.endsAt,
      nextSeasonDelayDays: previousSeason.nextSeasonDelayDays,
      currentDate,
    });

    // Pauses belong to one season, so the new one starts without any.
    const { seasonEndsAt } = await scheduleSeasonMatches({
      db: transaction,
      seasonId: nextSeason.id,
      seasonStartsAt: nextSeasonStartsAt,
    });

    // The season leaderboard key contains the season id, so the new season starts empty. Only the
    // cached snapshot is shared. Deleted before the commit: if Redis fails, the rollover is retried.
    if (!dryRun) {
      await deleteCachedSeasonLeaderboard();
    }

    return {
      status: "created",
      seasonId: nextSeason.id,
      seasonName: nextSeason.name,
      startsAt: nextSeasonStartsAt,
      endsAt: seasonEndsAt,
    };
  };

  return runPreviewableTransaction({ dryRun, run });
}
