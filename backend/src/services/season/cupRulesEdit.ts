import { getCupRules, type CupRules } from "@/config/cupRules";
import { type Transaction } from "@/lib/drizzle";
import { listCompetitionsProgress } from "@/repositories/competitionSetupRepository";
import { getCupForRulesUpdate, updateCupRules } from "@/repositories/cupRepository";
import { hasRewardPayoutForAnyId } from "@/repositories/rewardPayoutsRepository";
import {
  getSeasonByPreviousSeasonId,
  lockSeasonPendingMatches,
} from "@/repositories/seasonRepository";
import { lockExistingSeason } from "@/services/season/administration";
import { SeasonAdministrationError } from "@/services/seasonAdministrationError";

interface CupProps {
  db: Transaction;
  seasonId: string;
  cupId: string;
}

// The goals of a started cup were counted with its squad rule. The lock keeps the first round from
// starting until the commit.
async function assertCupNotStarted({ db, seasonId, cupId }: CupProps): Promise<void> {
  await lockSeasonPendingMatches({ db, seasonId });

  const competitions = await listCompetitionsProgress({ db, seasonIds: [seasonId] });

  if (competitions.some(({ id, startedMatches }) => id === cupId && startedMatches > 0)) {
    throw new SeasonAdministrationError(
      "cup_already_started",
      "The cup has already started and its goals were counted with the current squad rule, so usesSquads cannot change. The other rules still can."
    );
  }
}

// Rules that are not sent stay as they are. The season lock makes a rollover wait, or the edit wait for it.
export async function editCupRules({
  db,
  seasonId,
  cupId,
  prizes,
  usesSquads,
  repeatInNextSeason,
}: CupProps & Partial<CupRules>) {
  await lockExistingSeason({ db, seasonId });
  const cup = await getCupForRulesUpdate({ db, seasonId, cupId });

  if (!cup) {
    throw new SeasonAdministrationError(
      "competition_not_found",
      `The season has no cup with the id ${cupId}.`
    );
  }

  if (await hasRewardPayoutForAnyId({ db, ids: [cupId], type: "cup_prize" })) {
    throw new SeasonAdministrationError(
      "cup_prizes_already_paid",
      "The prizes of the cup were already paid, so its rules cannot change."
    );
  }

  // Only reached by cups without prizes: the others are paid before the rollover.
  if (await getSeasonByPreviousSeasonId({ db, previousSeasonId: seasonId })) {
    throw new SeasonAdministrationError(
      "season_already_rolled_over",
      "The next season was already created, so the rules of this cup cannot change. Edit the cups of the next season."
    );
  }

  const currentRules = getCupRules({ cupName: cup.name, cupRules: cup.cupRules });
  const cupRules: CupRules = {
    prizes: prizes ?? currentRules.prizes,
    usesSquads: usesSquads ?? currentRules.usesSquads,
    repeatInNextSeason: repeatInNextSeason ?? currentRules.repeatInNextSeason,
  };

  if (cupRules.usesSquads !== currentRules.usesSquads) {
    await assertCupNotStarted({ db, seasonId, cupId });
  }

  await updateCupRules({ db, cupId, cupRules });

  return { id: cup.id, name: cup.name, ...cupRules };
}
