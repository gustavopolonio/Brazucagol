import assert from "node:assert/strict";
import { test } from "node:test";

import { getLevelProgress, toLevelRows } from "./levels-view.ts";

test("maps the levels of the API to the ones of the screen", () => {
  assert.deepEqual(
    toLevelRows([
      { iconUrl: "https://icons.test/1.png", id: 1, name: "Peneira", requiredTotalGoals: 0 },
      { iconUrl: "level-2", id: 2, name: "Sub-8", requiredTotalGoals: 50 },
    ]),
    [
      {
        goalsRequired: 0,
        iconImageUrl: "https://icons.test/1.png",
        iconName: "star",
        levelNumber: 1,
        name: "Peneira",
      },
      { goalsRequired: 50, iconImageUrl: undefined, iconName: "star", levelNumber: 2, name: "Sub-8" },
    ],
  );
});

const LEVEL_ROWS = toLevelRows([
  { iconUrl: "level-1", id: 1, name: "Peneira", requiredTotalGoals: 0 },
  { iconUrl: "level-2", id: 2, name: "Sub-8", requiredTotalGoals: 50 },
  { iconUrl: "level-3", id: 3, name: "Sub-10", requiredTotalGoals: 250 },
]);

test("the progress goes from the goals of the level to the ones of the next level", () => {
  const cases: [number, number, number, number][] = [
    // level, total goals, goals remaining, percent
    [1, 0, 50, 0],
    [2, 50, 200, 0],
    [2, 100, 150, 25],
    [2, 249, 1, 99.5],
    // The level did not change yet, or the goals of the levels did.
    [2, 260, 0, 100],
    [2, 10, 240, 0],
  ];

  for (const [levelNumber, totalGoals, goalsRemaining, progressPercent] of cases) {
    assert.deepEqual(getLevelProgress(LEVEL_ROWS, { levelNumber, name: "Canhotinha10", totalGoals }), {
      currentLevel: LEVEL_ROWS[levelNumber - 1],
      goalsRemaining,
      nextLevel: LEVEL_ROWS[levelNumber],
      progressPercent,
    });
  }
});

test("the last level is complete, and a level out of the list has no progress", () => {
  const player = { name: "Canhotinha10", totalGoals: 900 };

  assert.deepEqual(getLevelProgress(LEVEL_ROWS, { ...player, levelNumber: 3 }), {
    currentLevel: LEVEL_ROWS[2],
    goalsRemaining: 0,
    progressPercent: 100,
  });
  assert.equal(getLevelProgress(LEVEL_ROWS, { ...player, levelNumber: 4 }), null);
});
