import assert from "node:assert/strict";
import { test } from "node:test";

import { toRankingRows } from "./ranking-view.ts";

test("maps the ranking of the API to the one of the screen", () => {
  const player = { id: "player-id", level: 3, name: "Canhotinha10" };
  const club = { id: "club-id", logoUrl: "https://crests.test/club.png", name: "Aurora Paulista" };
  const expectedRow = {
    clubId: "club-id",
    clubImageUrl: "https://crests.test/club.png",
    clubName: "Aurora Paulista",
    id: "player-id",
    levelNumber: 3,
    playerName: "Canhotinha10",
    position: 1,
    totalGoals: 812,
  };

  assert.deepEqual(
    toRankingRows([
      { club, player, position: 1, totalGoals: 812 },
      { club: { ...club, logoUrl: "javascript:alert(1)" }, player, position: 2, totalGoals: 812 },
      { club: { ...club, logoUrl: null }, player, position: 3, totalGoals: 812 },
      { club: null, player, position: 4, totalGoals: 812 },
    ]),
    [
      expectedRow,
      { ...expectedRow, clubImageUrl: undefined, position: 2 },
      { ...expectedRow, clubImageUrl: undefined, position: 3 },
      { ...expectedRow, clubId: undefined, clubImageUrl: undefined, clubName: null, position: 4 },
    ],
  );
});
