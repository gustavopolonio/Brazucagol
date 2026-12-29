import { parseArgs } from "node:util";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { listActiveClubs } from "@/repositories/clubRepository";
import { bootstrapCup, COPA_DO_BRASIL_NAME } from "@/services/cup";
import { getScriptArguments } from "@/utils/scriptArguments";

// Usage: pnpm bootstrap-cup -- --season-id <seasonId> [--cup-name "Copa Brazuca"]
async function runBootstrapCup() {
  const { values } = parseArgs({
    args: getScriptArguments(),
    options: {
      "season-id": { type: "string" },
      "cup-name": { type: "string", default: COPA_DO_BRASIL_NAME },
    },
  });
  const seasonId = values["season-id"];

  if (!z.uuid().safeParse(seasonId).success) {
    throw new Error('Usage: pnpm bootstrap-cup -- --season-id <seasonId> [--cup-name "<name>"]');
  }

  const clubsList = await listActiveClubs();

  await db.transaction((transaction) =>
    bootstrapCup({
      db: transaction,
      seasonId,
      cupName: values["cup-name"],
      clubIds: clubsList.map((club) => club.id),
    })
  );
}

runBootstrapCup()
  .then(() => {
    console.log("Cup Bootstrapped.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Bootstraping cup failed:", error);
    process.exit(1);
  });
