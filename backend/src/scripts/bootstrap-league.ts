import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { listActiveClubs } from "@/repositories/clubRepository";
import {
  bootstrapLeague,
  LEAGUE_DIVISION_LETTERS,
  randomlySplitClubsIntoDivisions,
} from "@/services/league";
import { createSeason, isValidSeasonName } from "@/services/season";
import { getScriptArguments } from "@/utils/scriptArguments";

const USAGE = `Usage: pnpm bootstrap-league -- (--season-id <seasonId> | --season-name <2025/2026>) [--clubs-file <path>]

  --clubs-file  JSON with the club names of each division: { "A": [...], "B": [...], "C": [...], "D": [...] }
                Without it, all the clubs are split randomly.`;

const clubsFileSchema = z.partialRecord(z.enum(LEAGUE_DIVISION_LETTERS), z.array(z.string()));

async function resolveDivisionClubIds(clubsFilePath: string | undefined): Promise<string[][]> {
  const clubsList = await listActiveClubs();

  if (!clubsFilePath) {
    return randomlySplitClubsIntoDivisions(clubsList.map((club) => club.id));
  }

  const clubNamesByDivision = clubsFileSchema.parse(
    JSON.parse(await readFile(clubsFilePath, "utf8"))
  );
  const clubIdByName = new Map(clubsList.map((club) => [club.name, club.id]));

  return LEAGUE_DIVISION_LETTERS.map((letter) =>
    (clubNamesByDivision[letter] ?? []).map((clubName) => {
      const clubId = clubIdByName.get(clubName);

      if (!clubId) {
        throw new Error(`Club "${clubName}" of division ${letter} was not found.`);
      }

      return clubId;
    })
  );
}

async function runBootstrapLeague() {
  const { values } = parseArgs({
    args: getScriptArguments(),
    options: {
      "season-id": { type: "string" },
      "season-name": { type: "string" },
      "clubs-file": { type: "string" },
    },
  });
  const seasonId = values["season-id"];
  const seasonName = values["season-name"];

  if (Boolean(seasonId) === Boolean(seasonName)) {
    throw new Error(USAGE);
  }

  if (seasonId && !z.uuid().safeParse(seasonId).success) {
    throw new Error(`Invalid season id "${seasonId}".`);
  }

  // The rollover derives the next season name from this one.
  if (seasonName && !isValidSeasonName(seasonName)) {
    throw new Error(
      `Season name must be two consecutive years like 2025/2026, got "${seasonName}".`
    );
  }

  console.log("Bootstraping league ...");

  const divisionClubIds = await resolveDivisionClubIds(values["clubs-file"]);

  await db.transaction(async (transaction) => {
    const leagueSeasonId = seasonId ?? (await createSeason(seasonName, { db: transaction })).id;

    await bootstrapLeague({ db: transaction, seasonId: leagueSeasonId, divisionClubIds });
  });
}

runBootstrapLeague()
  .then(() => {
    console.log("League Bootstrapped.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Bootstraping league failed:", error);
    process.exit(1);
  });
