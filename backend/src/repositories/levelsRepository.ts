import { asc, desc, eq, gt, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { levels, type Level } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type LevelRow = Pick<Level, "id" | "requiredTotalGoals">;

interface GetLevelForTotalGoalsProps {
  db: Transaction;
  totalGoals: number;
}

export async function getLevelForTotalGoals({
  db,
  totalGoals,
}: GetLevelForTotalGoalsProps): Promise<LevelRow | null> {
  const rows = await db
    .select({
      id: levels.id,
      requiredTotalGoals: levels.requiredTotalGoals,
    })
    .from(levels)
    .where(lte(levels.requiredTotalGoals, totalGoals))
    .orderBy(desc(levels.requiredTotalGoals))
    .limit(1);

  return rows[0] ?? null;
}

export type LevelWithNextRequirementRow = Pick<Level, "iconUrl"> & {
  name: Level["title"];
  // Null on the last level.
  nextLevelRequiredTotalGoals: number | null;
};

interface GetLevelWithNextRequirementProps {
  db: Transaction | DbClient;
  levelId: number;
}

export async function getLevelWithNextRequirement({
  db,
  levelId,
}: GetLevelWithNextRequirementProps): Promise<LevelWithNextRequirementRow | null> {
  const nextLevels = alias(levels, "next_levels");
  const rows = await db
    .select({
      name: levels.title,
      iconUrl: levels.iconUrl,
      nextLevelRequiredTotalGoals: nextLevels.requiredTotalGoals,
    })
    .from(levels)
    .leftJoin(nextLevels, gt(nextLevels.requiredTotalGoals, levels.requiredTotalGoals))
    .where(eq(levels.id, levelId))
    .orderBy(asc(nextLevels.requiredTotalGoals))
    .limit(1);

  return rows[0] ?? null;
}
