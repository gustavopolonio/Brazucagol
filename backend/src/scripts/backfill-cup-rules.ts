import { backfillCupRules } from "@/services/cup/rulesBackfill";

// Usage: pnpm backfill-cup-rules
backfillCupRules()
  .then((cupsCount) => {
    console.log(`Cup rules backfill finished. updatedCupsCount=${cupsCount}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error("Cup rules backfill failed:", error);
    process.exit(1);
  });
