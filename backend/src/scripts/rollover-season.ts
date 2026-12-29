import { z } from "zod";
import { rolloverSeason } from "@/services/season/rollover";
import { getScriptArguments } from "@/utils/scriptArguments";

// Usage: pnpm rollover-season -- <seasonId>
async function runRolloverSeason() {
  const [seasonId] = getScriptArguments();

  if (!z.uuid().safeParse(seasonId).success) {
    throw new Error("Usage: pnpm rollover-season -- <seasonId>");
  }

  return rolloverSeason(seasonId);
}

runRolloverSeason()
  .then((result) => {
    console.log("Season rollover result:", result);
    process.exit(result.status === "not_ready" ? 1 : 0);
  })
  .catch((error) => {
    console.error("Season rollover failed:", error);
    process.exit(1);
  });
