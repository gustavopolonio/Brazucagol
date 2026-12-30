import { TransactionRollbackError } from "drizzle-orm";
import { db, type Transaction } from "@/lib/drizzle";

interface RunPreviewableTransactionProps<Result> {
  dryRun: boolean;
  run: (transaction: Transaction) => Promise<Result>;
}

// With dryRun everything is rolled back after `run`, so a preview goes through exactly the same
// steps and checks as the real operation. `run` must not write outside the database in that case.
export async function runPreviewableTransaction<Result>({
  dryRun,
  run,
}: RunPreviewableTransactionProps<Result>): Promise<Result> {
  let result: Result;

  try {
    await db.transaction(async (transaction) => {
      result = await run(transaction);

      if (dryRun) {
        transaction.rollback();
      }
    });
  } catch (error) {
    if (!dryRun || !(error instanceof TransactionRollbackError)) {
      throw error;
    }
  }

  return result;
}
