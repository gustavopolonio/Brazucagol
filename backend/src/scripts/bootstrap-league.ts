import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { listActiveClubs } from "@/repositories/clubRepository";
import { LEAGUE_DIVISION_LETTERS } from "@/services/league";
import { addLeagueToSeason, createDraftSeason } from "@/services/season/administration";
import { getScriptArguments } from "@/utils/scriptArguments";

const USAGE = `Usage: pnpm bootstrap-league -- (--season-id <seasonId> | --season-name <2025/2026>) [--clubs-file <path>] [--skip-rollover]

  --clubs-file  JSON with the club names of each division: { "A": [...], "B": [...], "C": [...], "D": [...] }
                Without it, all the clubs are split randomly.
  --skip-rollover  With --season-name: create the season even if the rollover of the previous one would create it.`;

const clubsFileSchema = z.partialRecord(z.enum(LEAGUE_DIVISION_LETTERS), z.array(z.string()));

async function readDivisionClubIds(clubsFilePath: string): Promise<string[][]> {
  const clubsList = await listActiveClubs({ db });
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
      "skip-rollover": { type: "boolean", default: false },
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

  console.log("Bootstraping league ...");

  const clubsFilePath = values["clubs-file"];
  const divisionClubIds = clubsFilePath ? await readDivisionClubIds(clubsFilePath) : undefined;

  await db.transaction(async (transaction) => {
    const season = seasonName
      ? await createDraftSeason({
          db: transaction,
          seasonName,
          skipRollover: values["skip-rollover"],
        })
      : { id: seasonId };

    await addLeagueToSeason({ db: transaction, seasonId: season.id, divisionClubIds });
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
