import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_CLUB_KIT } from "../components/avatar3d/avatar3dConfig.ts";
import { completeAvatar3dConfig } from "../components/avatar3d/avatar3dOptions.ts";
import { ApiError, createApiClient } from "./api-client.ts";
import { createPublicProfileApi } from "./public-profile-api.ts";

const CLUB = { id: "club-id", logoUrl: null, name: "Aurora Paulista" };
const STATS = {
  firstMatchAt: "2026-01-02T22:00:00.000Z",
  freeKick: { attempts: 3, goals: 1 },
  hourGoals: 2,
  penalty: { attempts: 5, goals: 4 },
  rankingPosition: 12,
  roundGoals: 6,
  seasonGoals: 50,
  totalGoals: 60,
  trail: { attempts: 0, goals: 0 },
};
const RESPONSE = {
  achievements: [
    { code: "first_goal", description: "", iconKey: "first_goal", isUnlocked: false, name: "Gol", unlockedAt: null },
  ],
  avatar: { backgroundId: "vestiario", shirtNumber: 7, version: 2 },
  club: { ...CLUB, kit: DEFAULT_CLUB_KIT, role: "captain" },
  clubTitles: [{ competitionName: "Copa do Brasil", competitionType: "cup", titlesCount: 1 }],
  id: "player-id",
  isDeleted: false,
  level: { iconUrl: "level-1", id: 1, name: "Peneira" },
  name: "Canhotinha10",
  rankingPlacements: { hour: [{ placement: 2, timesCount: 3 }], round: [], season: [] },
  seasonPlacements: [{ placement: 4, seasonName: "2025/2026" }],
  stats: STATS,
  transfers: [{ fromClub: CLUB, toClub: { ...CLUB, id: "new-club-id" }, transferredAt: "2026-01-02T22:00:00.000Z" }],
};

function createTestApi(responseBody: unknown, status = 200) {
  const urls: string[] = [];
  const publicProfileApi = createPublicProfileApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      urls.push(String(input));
      return Response.json(responseBody, { status });
    },
  }));

  return { publicProfileApi, urls };
}

test("reads the profile of a player", async () => {
  const { publicProfileApi, urls } = createTestApi(RESPONSE);

  assert.deepEqual(await publicProfileApi.getPublicProfile("player-id"), {
    ...RESPONSE,
    avatar: completeAvatar3dConfig({ backgroundId: "vestiario", shirtNumber: 7 }),
  });
  assert.deepEqual(urls, ["http://api.test/players/player-id/profile"]);
});

test("reads a player without avatar, club, season, round, match or position", async () => {
  const stats = { ...STATS, firstMatchAt: null, rankingPosition: null, roundGoals: null, seasonGoals: null };
  const { publicProfileApi } = createTestApi({ ...RESPONSE, avatar: null, club: null, stats });
  const profile = await publicProfileApi.getPublicProfile("player-id");

  assert.deepEqual([profile?.avatar, profile?.club, profile?.stats], [completeAvatar3dConfig(null), null, stats]);
});

test("a club without a kit, with one that cannot be read or of an older backend has none", async () => {
  for (const kit of [null, undefined, "blue"]) {
    const { publicProfileApi } = createTestApi({ ...RESPONSE, club: { ...RESPONSE.club, kit } });

    assert.equal((await publicProfileApi.getPublicProfile("player-id"))?.club?.kit, null);
  }
});

test("a deleted player has a profile, and an older backend does not say who was deleted", async () => {
  const cases: [unknown, boolean][] = [[true, true], [false, false], [undefined, false]];

  for (const [isDeleted, expectedIsDeleted] of cases) {
    const { publicProfileApi } = createTestApi({ ...RESPONSE, avatar: null, club: null, isDeleted });

    assert.equal((await publicProfileApi.getPublicProfile("player-id"))?.isDeleted, expectedIsDeleted);
  }
});

test("a player that does not exist, or an id that is not one, is not an error", async () => {
  assert.equal(
    await createTestApi({ error: "Player not found." }, 404).publicProfileApi.getPublicProfile("player-id"),
    null,
  );

  const { publicProfileApi, urls } = createTestApi({ error: "ValidationError" }, 400);
  assert.equal(await publicProfileApi.getPublicProfile("../clubs"), null);
  assert.deepEqual(urls, ["http://api.test/players/..%2Fclubs/profile"]);
});

test("keeps the other errors of the API", async () => {
  await assert.rejects(createTestApi({ error: "Error" }, 500).publicProfileApi.getPublicProfile("player-id"), ApiError);
});

test("rejects a profile that it cannot read", async () => {
  const unreadableResponses = [
    null,
    [],
    {},
    { ...RESPONSE, name: null },
    { ...RESPONSE, club: undefined },
    { ...RESPONSE, club: CLUB },
    { ...RESPONSE, level: null },
    { ...RESPONSE, stats: undefined },
    { ...RESPONSE, stats: { ...STATS, totalGoals: "60" } },
    { ...RESPONSE, stats: { ...STATS, roundGoals: undefined } },
    { ...RESPONSE, stats: { ...STATS, firstMatchAt: "yesterday" } },
    { ...RESPONSE, stats: { ...STATS, penalty: { goals: 4 } } },
  ];

  for (const response of unreadableResponses) {
    await assert.rejects(createTestApi(response).publicProfileApi.getPublicProfile("player-id"), /cannot be read/);
  }

  for (const listName of ["achievements", "clubTitles", "rankingPlacements", "seasonPlacements", "transfers"]) {
    await assert.rejects(
      createTestApi({ ...RESPONSE, [listName]: undefined }).publicProfileApi.getPublicProfile("player-id"),
      /without the list/,
    );
  }
});
