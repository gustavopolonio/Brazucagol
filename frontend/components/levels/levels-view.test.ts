import assert from "node:assert/strict";
import { test } from "node:test";

import { toLevelRows } from "./levels-view.ts";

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
