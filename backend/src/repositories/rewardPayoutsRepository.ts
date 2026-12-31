import { and, eq, inArray, sql } from "drizzle-orm";
import { rewardPayouts, type RewardPayoutType } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

interface TryCreateRewardPayoutProps {
  db: Transaction;
  type: RewardPayoutType;
  periodKey: string;
}

// Returns false when the batch was already paid. A concurrent run waits here until the other
// transaction commits (then gets false) or rolls back (then gets true).
export async function tryCreateRewardPayout({
  db,
  type,
  periodKey,
}: TryCreateRewardPayoutProps): Promise<boolean> {
  const rows = await db
    .insert(rewardPayouts)
    .values({ type, periodKey })
    .onConflictDoNothing({ target: [rewardPayouts.type, rewardPayouts.periodKey] })
    .returning({ id: rewardPayouts.id });

  return rows.length > 0;
}

interface HasRewardPayoutProps {
  db: Transaction | DbClient;
  type: RewardPayoutType;
  periodKey: string;
}

export async function hasRewardPayout({
  db,
  type,
  periodKey,
}: HasRewardPayoutProps): Promise<boolean> {
  const rows = await db
    .select({ id: rewardPayouts.id })
    .from(rewardPayouts)
    .where(and(eq(rewardPayouts.type, type), eq(rewardPayouts.periodKey, periodKey)));

  return rows.length > 0;
}

interface HasRewardPayoutForAnyIdProps {
  db: Transaction;
  ids: string[]; // Season, competition or match ids
  type?: RewardPayoutType; // Every type when omitted
}

// Except for the hour rewards, the period key starts with the id of what was rewarded.
export async function hasRewardPayoutForAnyId({
  db,
  ids,
  type,
}: HasRewardPayoutForAnyIdProps): Promise<boolean> {
  const rows = await db
    .select({ id: rewardPayouts.id })
    .from(rewardPayouts)
    .where(
      and(
        inArray(sql`split_part(${rewardPayouts.periodKey}, ':', 1)`, ids),
        type ? eq(rewardPayouts.type, type) : undefined
      )
    )
    .limit(1);

  return rows.length > 0;
}
