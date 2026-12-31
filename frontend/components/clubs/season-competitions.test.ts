import assert from "node:assert/strict";
import { test } from "node:test";

import type { Season } from "@/lib/competitions-api";

import { createSeasonCompetitionsLoader, getSquadCups } from "./season-competitions.ts";

const SEASON: Season = { endsAt: null, id: "season-id", name: "2026/2027", startsAt: null };
const COMPETITIONS = { cups: [{ id: "cup-id", name: "Copa Brazuca", usesSquads: true }], leagues: [] };
const { signal } = new AbortController();

test("loads the season and its competitions only once", async () => {
  const requests: string[] = [];
  const loadSeasonCompetitions = createSeasonCompetitionsLoader({
    getCurrentSeason: async () => {
      requests.push("season");
      return SEASON;
    },
    getSeasonCompetitions: async (seasonId) => {
      requests.push(`competitions of ${seasonId}`);
      return COMPETITIONS;
    },
  });

  assert.deepEqual(await loadSeasonCompetitions(signal), { ...COMPETITIONS, season: SEASON });
  assert.deepEqual(await loadSeasonCompetitions(signal), { ...COMPETITIONS, season: SEASON });
  assert.deepEqual(requests, ["season", "competitions of season-id"]);
});

test("tries again after no season and after a failure", async () => {
  const seasons = [null, SEASON, SEASON];
  const answers = [Promise.reject(new Error("offline")), Promise.resolve(COMPETITIONS)];
  const loadSeasonCompetitions = createSeasonCompetitionsLoader({
    getCurrentSeason: async () => seasons.shift() ?? null,
    getSeasonCompetitions: () => answers.shift() ?? assert.fail("one request too many"),
  });

  assert.equal(await loadSeasonCompetitions(signal), null);
  await assert.rejects(loadSeasonCompetitions(signal), /offline/);
  assert.deepEqual(await loadSeasonCompetitions(signal), { ...COMPETITIONS, season: SEASON });
});

test("the cups with squads are the ones that the API says, whatever their names", () => {
  const customCup = { id: "custom-id", name: "Copa Verão", usesSquads: true };

  assert.deepEqual(getSquadCups([{ id: "cup-id", name: "Copa Brazuca", usesSquads: false }, customCup]), [customCup]);
});
