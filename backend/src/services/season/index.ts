import { db as databaseClient, type Transaction } from "@/lib/drizzle";
import { insertSeason } from "@/repositories/seasonRepository";

const SEASON_NAME_PATTERN = /^(\d{4})\/(\d{4})$/;

export function isValidSeasonName(seasonName: string): boolean {
  const years = SEASON_NAME_PATTERN.exec(seasonName);

  return years !== null && Number(years[2]) === Number(years[1]) + 1;
}

// "2025/2026" -> "2026/2027"
export function getNextSeasonName(seasonName: string): string {
  if (!isValidSeasonName(seasonName)) {
    throw new Error(
      `Season name must be two consecutive years like 2025/2026, got "${seasonName}".`
    );
  }

  const lastYear = Number(seasonName.split("/")[1]);

  return `${lastYear}/${lastYear + 1}`;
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
