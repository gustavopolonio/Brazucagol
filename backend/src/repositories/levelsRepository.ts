import { asc, desc, lte } from "drizzle-orm";
import { levels, type Level } from "@/db/schema";
import { db, type Transaction } from "@/lib/drizzle";

export type LevelRow = Pick<Level, "id" | "requiredTotalGoals">;
export type LevelDetailsRow = Pick<Level, "id" | "iconUrl" | "requiredTotalGoals"> & {
  name: Level["title"];
};

export async function listLevels(): Promise<LevelDetailsRow[]> {
  return db
    .select({
      id: levels.id,
      name: levels.title,
      iconUrl: levels.iconUrl,
      requiredTotalGoals: levels.requiredTotalGoals,
    })
    .from(levels)
    .orderBy(asc(levels.requiredTotalGoals));
}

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
