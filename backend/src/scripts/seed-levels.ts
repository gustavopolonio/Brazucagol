import { db } from "@/lib/drizzle";
import { upsertLevels, type LevelSeed } from "@/repositories/levelsRepository";

/*
 * LEVELS CONFIG: edit names, icons and thresholds here, then re-run `pnpm seed:levels`.
 *
 * - id: level number (players.level). Keep it contiguous, starting at 1.
 * - title: placeholder until the real names are defined.
 * - iconUrl: placeholder key (`level-{id}`), not a real URL yet. Replace it with the image URL.
 * - requiredTotalGoals: 0 for level 1, then round(50 * (id - 1)^2.5) rounded to the nearest 10.
 */
const levelSeeds: LevelSeed[] = [
  { id: 1, title: "Level 1", iconUrl: "level-1", requiredTotalGoals: 0 },
  { id: 2, title: "Level 2", iconUrl: "level-2", requiredTotalGoals: 50 },
  { id: 3, title: "Level 3", iconUrl: "level-3", requiredTotalGoals: 280 },
  { id: 4, title: "Level 4", iconUrl: "level-4", requiredTotalGoals: 780 },
  { id: 5, title: "Level 5", iconUrl: "level-5", requiredTotalGoals: 1600 },
  { id: 6, title: "Level 6", iconUrl: "level-6", requiredTotalGoals: 2800 },
  { id: 7, title: "Level 7", iconUrl: "level-7", requiredTotalGoals: 4410 },
  { id: 8, title: "Level 8", iconUrl: "level-8", requiredTotalGoals: 6480 },
  { id: 9, title: "Level 9", iconUrl: "level-9", requiredTotalGoals: 9050 },
  { id: 10, title: "Level 10", iconUrl: "level-10", requiredTotalGoals: 12150 },
  { id: 11, title: "Level 11", iconUrl: "level-11", requiredTotalGoals: 15810 },
  { id: 12, title: "Level 12", iconUrl: "level-12", requiredTotalGoals: 20070 },
  { id: 13, title: "Level 13", iconUrl: "level-13", requiredTotalGoals: 24940 },
  { id: 14, title: "Level 14", iconUrl: "level-14", requiredTotalGoals: 30470 },
  { id: 15, title: "Level 15", iconUrl: "level-15", requiredTotalGoals: 36670 },
  { id: 16, title: "Level 16", iconUrl: "level-16", requiredTotalGoals: 43570 },
  { id: 17, title: "Level 17", iconUrl: "level-17", requiredTotalGoals: 51200 },
  { id: 18, title: "Level 18", iconUrl: "level-18", requiredTotalGoals: 59580 },
  { id: 19, title: "Level 19", iconUrl: "level-19", requiredTotalGoals: 68730 },
  { id: 20, title: "Level 20", iconUrl: "level-20", requiredTotalGoals: 78680 },
  { id: 21, title: "Level 21", iconUrl: "level-21", requiredTotalGoals: 89440 },
  { id: 22, title: "Level 22", iconUrl: "level-22", requiredTotalGoals: 101050 },
  { id: 23, title: "Level 23", iconUrl: "level-23", requiredTotalGoals: 113510 },
  { id: 24, title: "Level 24", iconUrl: "level-24", requiredTotalGoals: 126850 },
  { id: 25, title: "Level 25", iconUrl: "level-25", requiredTotalGoals: 141090 },
  { id: 26, title: "Level 26", iconUrl: "level-26", requiredTotalGoals: 156250 },
  { id: 27, title: "Level 27", iconUrl: "level-27", requiredTotalGoals: 172350 },
  { id: 28, title: "Level 28", iconUrl: "level-28", requiredTotalGoals: 189400 },
  { id: 29, title: "Level 29", iconUrl: "level-29", requiredTotalGoals: 207430 },
  { id: 30, title: "Level 30", iconUrl: "level-30", requiredTotalGoals: 226450 },
  { id: 31, title: "Level 31", iconUrl: "level-31", requiredTotalGoals: 246480 },
  { id: 32, title: "Level 32", iconUrl: "level-32", requiredTotalGoals: 267530 },
  { id: 33, title: "Level 33", iconUrl: "level-33", requiredTotalGoals: 289630 },
  { id: 34, title: "Level 34", iconUrl: "level-34", requiredTotalGoals: 312790 },
  { id: 35, title: "Level 35", iconUrl: "level-35", requiredTotalGoals: 337030 },
  { id: 36, title: "Level 36", iconUrl: "level-36", requiredTotalGoals: 362360 },
  { id: 37, title: "Level 37", iconUrl: "level-37", requiredTotalGoals: 388800 },
  { id: 38, title: "Level 38", iconUrl: "level-38", requiredTotalGoals: 416370 },
  { id: 39, title: "Level 39", iconUrl: "level-39", requiredTotalGoals: 445070 },
  { id: 40, title: "Level 40", iconUrl: "level-40", requiredTotalGoals: 474930 },
  { id: 41, title: "Level 41", iconUrl: "level-41", requiredTotalGoals: 505960 },
  { id: 42, title: "Level 42", iconUrl: "level-42", requiredTotalGoals: 538180 },
  { id: 43, title: "Level 43", iconUrl: "level-43", requiredTotalGoals: 571600 },
  { id: 44, title: "Level 44", iconUrl: "level-44", requiredTotalGoals: 606240 },
  { id: 45, title: "Level 45", iconUrl: "level-45", requiredTotalGoals: 642100 },
  { id: 46, title: "Level 46", iconUrl: "level-46", requiredTotalGoals: 679210 },
  { id: 47, title: "Level 47", iconUrl: "level-47", requiredTotalGoals: 717570 },
  { id: 48, title: "Level 48", iconUrl: "level-48", requiredTotalGoals: 757210 },
  { id: 49, title: "Level 49", iconUrl: "level-49", requiredTotalGoals: 798130 },
  { id: 50, title: "Level 50", iconUrl: "level-50", requiredTotalGoals: 840350 },
];

async function seedLevels() {
  console.log("Seeding levels...");

  await upsertLevels({ db, levelSeeds });

  console.log(`Upserted ${levelSeeds.length} levels.`);
}

seedLevels()
  .then(() => {
    console.log("Levels seed finished.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Levels seed failed:", error);
    process.exit(1);
  });
