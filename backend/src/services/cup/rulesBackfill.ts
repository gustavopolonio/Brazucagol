import { getCupRules } from "@/config/cupRules";
import { db } from "@/lib/drizzle";
import { listCupsWithoutRules, setMissingCupRules } from "@/repositories/cupRepository";

// Stores the rules that the cups already had because of their names. Safe to run more than once: cups
// with rules are not changed.
export async function backfillCupRules(): Promise<number> {
  return db.transaction(async (transaction) => {
    const cups = await listCupsWithoutRules({ db: transaction });

    for (const { id, name } of cups) {
      await setMissingCupRules({
        db: transaction,
        cupId: id,
        cupRules: getCupRules({ cupName: name, cupRules: null }),
      });
    }

    return cups.length;
  });
}
