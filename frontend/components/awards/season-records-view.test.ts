import assert from "node:assert/strict";
import { test } from "node:test";

import { toSeasonRecordCards } from "./season-records-view.ts";

test("maps the records of the API to the ones of the screen", () => {
  assert.deepEqual(
    toSeasonRecordCards([
      {
        goals: 48,
        holders: [
          {
            club: { id: "club-id", logoUrl: "https://crests.test/club.png", name: "Aurora Paulista" },
            id: "first-player-id",
            name: "Canhotinha10",
          },
          {
            club: { id: "club-id", logoUrl: "javascript:alert(1)", name: "Aurora Paulista" },
            id: "second-player-id",
            name: "ReiDoDrible",
          },
          { club: null, id: "third-player-id", name: "Golaco89" },
        ],
        recordedAt: "2026-12-30T01:00:05.000Z",
        type: "hour_goals",
      },
      { goals: 152, holders: [], recordedAt: "2026-12-30T22:00:20.000Z", type: "round_goals" },
    ]),
    [
      {
        goals: 48,
        holders: [
          {
            clubImageUrl: "https://crests.test/club.png",
            clubName: "Aurora Paulista",
            id: "first-player-id",
            playerName: "Canhotinha10",
          },
          {
            clubImageUrl: undefined,
            clubName: "Aurora Paulista",
            id: "second-player-id",
            playerName: "ReiDoDrible",
          },
          { clubImageUrl: undefined, clubName: null, id: "third-player-id", playerName: "Golaco89" },
        ],
        recordedAtText: "29/12/2026, 22:00",
        title: "Recorde da hora",
        type: "hour_goals",
      },
      { goals: 152, holders: [], recordedAtText: "30/12/2026, 19:00", title: "Recorde da rodada", type: "round_goals" },
    ],
  );
});
