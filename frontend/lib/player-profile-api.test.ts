import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_CLUB_KIT } from "../components/avatar3d/avatar3dConfig.ts";
import { ApiError, createApiClient } from "./api-client.ts";
import { createPlayerProfileApi } from "./player-profile-api.ts";

const CLUB = {
  id: "club-id",
  kit: DEFAULT_CLUB_KIT,
  logoUrl: "https://crests.test/club.png",
  name: "Aurora Paulista",
  primaryColor: "#112233",
  role: "captain",
};
const LEVEL = { goalsToNextLevel: 38, iconUrl: "level-1", id: 1, name: "Peneira", nextLevelRequiredTotalGoals: 50 };
const RESPONSE = {
  club: CLUB,
  coins: 100,
  id: "player-id",
  isVipActive: true,
  items: [],
  level: LEVEL,
  name: "Canhotinha10",
  nextClub: null,
  seasonGoals: 5,
  totalGoals: 12,
  unreadNotificationsCount: 0,
  vipExpiresAt: "2027-01-05T12:30:00.000Z",
};

function createTestApi(responseBody: unknown, status = 200) {
  const requests: { credentials: string | undefined; url: string }[] = [];
  const playerProfileApi = createPlayerProfileApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({ credentials: init?.credentials, url: String(input) });
      return Response.json(responseBody, { status });
    },
  }));

  return { playerProfileApi, requests };
}

test("reads the profile of the logged in player", async () => {
  const { playerProfileApi, requests } = createTestApi(RESPONSE);

  assert.deepEqual(await playerProfileApi.getPlayerProfile(), {
    club: CLUB,
    id: "player-id",
    isVipActive: true,
    level: LEVEL,
    name: "Canhotinha10",
    seasonGoals: 5,
    totalGoals: 12,
    vipExpiresAt: new Date("2027-01-05T12:30:00.000Z"),
  });
  assert.deepEqual(requests, [{ credentials: "include", url: "http://api.test/players/me" }]);
});

test("reads a player without club, season, VIP, next level or details of the level", async () => {
  const level = { ...LEVEL, iconUrl: null, name: null, nextLevelRequiredTotalGoals: null };
  const { playerProfileApi } = createTestApi({
    ...RESPONSE,
    club: null,
    isVipActive: false,
    level,
    seasonGoals: null,
    vipExpiresAt: null,
  });
  const profile = await playerProfileApi.getPlayerProfile();

  assert.deepEqual([profile.club, profile.seasonGoals, profile.vipExpiresAt], [null, null, null]);
  assert.deepEqual(profile.level, level);
});

test("a club without a kit, with one that cannot be read or of an older backend has none", async () => {
  for (const kit of [null, undefined, "blue", { ...DEFAULT_CLUB_KIT, socks: null }]) {
    const { playerProfileApi } = createTestApi({ ...RESPONSE, club: { ...CLUB, kit } });

    assert.deepEqual((await playerProfileApi.getPlayerProfile()).club, { ...CLUB, kit: null });
  }
});

test("rejects a profile that it cannot read", async () => {
  const unreadableResponses = [
    null,
    "text",
    [],
    {},
    { ...RESPONSE, id: undefined },
    { ...RESPONSE, name: null },
    { ...RESPONSE, totalGoals: "12" },
    { ...RESPONSE, seasonGoals: undefined },
    { ...RESPONSE, isVipActive: "true" },
    { ...RESPONSE, vipExpiresAt: "tomorrow" },
    { ...RESPONSE, vipExpiresAt: 1_800_000_000 },
    { ...RESPONSE, level: null },
    { ...RESPONSE, level: { ...LEVEL, id: "1" } },
    { ...RESPONSE, level: { ...LEVEL, name: 1 } },
    { ...RESPONSE, level: { ...LEVEL, nextLevelRequiredTotalGoals: undefined } },
    { ...RESPONSE, club: undefined },
    { ...RESPONSE, club: { ...CLUB, id: undefined } },
    { ...RESPONSE, club: { ...CLUB, name: null } },
    { ...RESPONSE, club: { ...CLUB, logoUrl: 1 } },
    { ...RESPONSE, club: { ...CLUB, primaryColor: 1 } },
  ];

  for (const response of unreadableResponses) {
    await assert.rejects(createTestApi(response).playerProfileApi.getPlayerProfile(), /cannot be read/);
  }
});

test("keeps the error of the API", async () => {
  await assert.rejects(createTestApi({ error: "Unauthorized" }, 401).playerProfileApi.getPlayerProfile(), ApiError);
});
