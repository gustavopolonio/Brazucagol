import { type Competition, type Season } from "@/db/schema";
import { type Transaction } from "@/lib/drizzle";
import {
  deleteCompetition,
  type CompetitionProgressRow,
} from "@/repositories/competitionSetupRepository";
import { hasRewardPayoutForAnyId } from "@/repositories/rewardPayoutsRepository";
import { deleteSeason, lockSeasonsCalendar } from "@/repositories/seasonRepository";
import { lockSeasonBeforeFirstRound } from "@/services/season/administration";
import { SeasonAdministrationError } from "@/services/seasonAdministrationError";

interface SeasonProps {
  db: Transaction;
  seasonId: string;
}

async function lockDraftSeason({ db, seasonId }: SeasonProps) {
  const { season, competitions } = await lockSeasonBeforeFirstRound({ db, seasonId });

  if (competitions.some((competition) => competition.scheduledMatches > 0)) {
    throw new SeasonAdministrationError(
      "season_already_scheduled",
      "The season has a calendar, so nothing in it can be deleted. Cancel its start first."
    );
  }

  const hasPayouts = await hasRewardPayoutForAnyId({
    db,
    ids: [seasonId, ...competitions.map((competition) => competition.id)],
  });

  if (hasPayouts) {
    throw new SeasonAdministrationError(
      "season_has_payouts",
      "Rewards of the season were already paid, so nothing in it can be deleted."
    );
  }

  return { season, competitions };
}

// The promotions and relegations that made this league are stored with the previous season, which is
// rolled over only once. Without the league they would be lost.
function assertNotCreatedByRollover(season: Season): void {
  if (season.previousSeasonId) {
    throw new SeasonAdministrationError(
      "season_created_by_rollover",
      "The season was created by the rollover, with the promotions and relegations of the previous one. Only its cups can be deleted."
    );
  }
}

function describeCompetition({ id, type, name, totalMatches }: CompetitionProgressRow) {
  return { id, type, name, totalMatches };
}

// Deletes its competitions and pauses too. Returns what was deleted.
export async function deleteDraftSeason({ db, seasonId }: SeasonProps) {
  await lockSeasonsCalendar({ db });
  const { season, competitions } = await lockDraftSeason({ db, seasonId });
  assertNotCreatedByRollover(season);

  await deleteSeason({ db, seasonId });

  return {
    id: season.id,
    name: season.name,
    competitions: competitions.map(describeCompetition),
  };
}

interface DeleteDraftCompetitionProps extends SeasonProps {
  competitionId: string;
  type: Competition["type"];
}

// Deletes its matches, standings and squads too. Returns what was deleted.
export async function deleteDraftCompetition({
  db,
  seasonId,
  competitionId,
  type,
}: DeleteDraftCompetitionProps) {
  const { season, competitions } = await lockDraftSeason({ db, seasonId });
  const competition = competitions.find(
    (seasonCompetition) => seasonCompetition.id === competitionId && seasonCompetition.type === type
  );

  if (!competition) {
    throw new SeasonAdministrationError(
      "competition_not_found",
      `The season has no ${type} with the id ${competitionId}.`
    );
  }

  if (type === "league") {
    assertNotCreatedByRollover(season);
  }

  await deleteCompetition({ db, competitionId });

  return describeCompetition(competition);
}
