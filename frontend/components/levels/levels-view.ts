import type { LevelData } from "@/components/levels/levels-data";
import type { Level } from "@/lib/game-data-api";

import { getImageUrl } from "../../lib/image-url.ts";

/** `iconName` is the icon to show when there is no `iconImageUrl`, or when it does not load. */
export type LevelRow = LevelData & {
  iconImageUrl?: string;
};

export function toLevelRows(levels: Level[]): LevelRow[] {
  return levels.map(({ iconUrl, id, name, requiredTotalGoals }) => ({
    goalsRequired: requiredTotalGoals,
    iconImageUrl: getImageUrl(iconUrl),
    iconName: "star",
    levelNumber: id,
    name,
  }));
}
