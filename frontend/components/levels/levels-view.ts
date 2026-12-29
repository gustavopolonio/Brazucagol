import type { LevelData } from "@/components/levels/levels-data";
import type { Level } from "@/lib/game-data-api";

import { getImageUrl } from "../../lib/image-url.ts";

/** `iconName` is the icon to show when there is no `iconImageUrl`, or when it does not load. */
export type LevelRow = LevelData & {
  iconImageUrl?: string;
};

/** The player of the level summary. */
export type LevelsPlayer = {
  levelNumber: number;
  name: string;
  totalGoals: number;
};

export type LevelProgress = {
  currentLevel: LevelRow;
  goalsRemaining: number;
  /** Missing in the last level. */
  nextLevel?: LevelRow;
  progressPercent: number;
};

/** The server decides the level of the player. `null` when it is not in the list. */
export function getLevelProgress(
  levelRows: LevelRow[],
  { levelNumber, totalGoals }: LevelsPlayer,
): LevelProgress | null {
  const currentLevel = levelRows.find((level) => level.levelNumber === levelNumber);
  const nextLevel = levelRows.find((level) => level.levelNumber === levelNumber + 1);

  if (!currentLevel) {
    return null;
  }

  if (!nextLevel) {
    return { currentLevel, goalsRemaining: 0, progressPercent: 100 };
  }

  const goalsOfLevel = nextLevel.goalsRequired - currentLevel.goalsRequired;
  const progressPercent = goalsOfLevel > 0 ? ((totalGoals - currentLevel.goalsRequired) / goalsOfLevel) * 100 : 0;

  return {
    currentLevel,
    goalsRemaining: Math.max(0, nextLevel.goalsRequired - totalGoals),
    nextLevel,
    progressPercent: Math.min(100, Math.max(0, progressPercent)),
  };
}

export function toLevelRows(levels: Level[]): LevelRow[] {
  return levels.map(({ iconUrl, id, name, requiredTotalGoals }) => ({
    goalsRequired: requiredTotalGoals,
    iconImageUrl: getImageUrl(iconUrl),
    iconName: "star",
    levelNumber: id,
    name,
  }));
}
