import { db as databaseClient, type Transaction } from "@/lib/drizzle";
import {
  getSeasonByPreviousSeasonId,
  getSeasonForUpdate,
  insertSeason,
  updateSeasonNextSeasonDelayDays,
} from "@/repositories/seasonRepository";
import { SeasonAdministrationError } from "@/services/seasonAdministrationError";

const SEASON_NAME_PATTERN = /^(\d{4})\/(\d{4})$/;

export function isValidSeasonName(seasonName: string): boolean {
  const years = SEASON_NAME_PATTERN.exec(seasonName);

  return years !== null && Number(years[2]) === Number(years[1]) + 1;
}

// "2025/2026" -> "2026/2027"
export function getNextSeasonName(seasonName: string): string {
  if (!isValidSeasonName(seasonName)) {
    throw new SeasonAdministrationError(
      "invalid_season_name",
      `Season name must be two consecutive years like 2025/2026, got "${seasonName}".`
    );
  }

  const lastYear = Number(seasonName.split("/")[1]);

  return `${lastYear}/${lastYear + 1}`;
}

// "2025/2026" -> "2024/2025"
export function getPreviousSeasonName(seasonName: string): string {
  const firstYear = seasonName.split("/")[0];

  return `${String(Number(firstYear) - 1).padStart(4, "0")}/${firstYear}`;
}

type CreateSeasonOptions = {
  db?: Transaction;
  previousSeasonId?: string;
  startsAt?: Date;
  endsAt?: Date;
};

export async function createSeason(seasonName: string, options: CreateSeasonOptions = {}) {
  console.log("Creating season...");

  const season = await insertSeason({
    db: options.db ?? databaseClient,
    season: {
      name: seasonName,
      startsAt: options.startsAt,
      endsAt: options.endsAt,
      previousSeasonId: options.previousSeasonId,
    },
  });

  console.log(`
    Season created:
    id: ${season.id}
    name: ${season.name}
  `);

  return season;
}

interface ChangeNextSeasonDelayProps {
  seasonId: string;
  nextSeasonDelayDays: number;
}

export type ChangeNextSeasonDelayResult = "updated" | "season_not_found" | "already_rolled_over";

// Takes the same season row lock as the rollover, so the change is either used by the rollover or
// refused because the next season already exists.
export async function changeNextSeasonDelay({
  seasonId,
  nextSeasonDelayDays,
}: ChangeNextSeasonDelayProps): Promise<ChangeNextSeasonDelayResult> {
  return databaseClient.transaction(async (transaction) => {
    const season = await getSeasonForUpdate({ db: transaction, seasonId });

    if (!season) {
      return "season_not_found";
    }

    const nextSeason = await getSeasonByPreviousSeasonId({
      db: transaction,
      previousSeasonId: seasonId,
    });

    if (nextSeason) {
      return "already_rolled_over";
    }

    await updateSeasonNextSeasonDelayDays({ db: transaction, seasonId, nextSeasonDelayDays });

    return "updated";
  });
}
