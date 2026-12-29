import assert from "node:assert/strict";
import { test } from "node:test";

import type { PlayerProfile } from "../../lib/player-profile-api.ts";
import { toPlayerProfileData } from "./profile-view.ts";

const CLUB = { id: "club-id", logoUrl: "https://crests.test/club.png", name: "Aurora Paulista", role: "captain" };
const PROFILE: PlayerProfile = {
  club: CLUB,
  isVipActive: false,
  level: { iconUrl: "level-5", id: 5, name: "Sub-14", nextLevelRequiredTotalGoals: 2800 },
  name: "Canhotinha10",
  seasonGoals: 1200,
  totalGoals: 2100,
  vipExpiresAt: null,
};

test("maps the profile of the API to the one of the screen, without what the API does not send", () => {
  assert.deepEqual(toPlayerProfileData(PROFILE), {
    clubId: "club-id",
    clubImageUrl: "https://crests.test/club.png",
    clubName: "Aurora Paulista",
    clubRoleLabel: "capitão",
    conversionMetrics: [],
    isCaptain: true,
    kickSummaryStats: [
      { label: "Gols", value: "2.100" },
      { label: "Temporada", value: "1.200" },
    ],
    level: { iconImageUrl: undefined, name: "Sub-14", number: 5 },
    playerName: "Canhotinha10",
  });
});

test("shows only the roles that the screen knows", () => {
  const cases: [string | null, string | undefined][] = [
    ["president", "presidente"],
    ["vice_president", "vice-presidente"],
    ["director", "diretor"],
    ["player", undefined],
    ["new_role", undefined],
    [null, undefined],
  ];

  for (const [role, clubRoleLabel] of cases) {
    const profileData = toPlayerProfileData({ ...PROFILE, club: { ...CLUB, role } });

    assert.deepEqual([profileData.clubRoleLabel, profileData.isCaptain], [clubRoleLabel, false]);
  }
});

test("a player without a club or a season", () => {
  const profileData = toPlayerProfileData({ ...PROFILE, club: null, seasonGoals: null });

  assert.deepEqual(
    [profileData.clubId, profileData.clubImageUrl, profileData.clubName, profileData.clubRoleLabel, profileData.isCaptain],
    [undefined, undefined, null, undefined, false],
  );
  assert.deepEqual(profileData.kickSummaryStats.at(-1), { label: "Temporada", value: "–" });
});

test("only an http(s) address is an image", () => {
  const profileData = toPlayerProfileData({ ...PROFILE, club: { ...CLUB, logoUrl: "javascript:alert(1)" } });

  assert.equal(profileData.clubImageUrl, undefined);
});
