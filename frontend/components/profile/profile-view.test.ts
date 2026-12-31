import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_CLUB_KIT } from "../avatar3d/avatar3dConfig.ts";
import { completeAvatar3dConfig } from "../avatar3d/avatar3dOptions.ts";
import type { PublicPlayerProfile } from "../../lib/public-profile-api.ts";
import { getPlayerHref, toPlayerProfileData } from "./profile-view.ts";

const CLUB = { id: "club-id", kit: null, logoUrl: "https://crests.test/club.png", name: "Aurora Paulista", role: "captain" };
const PROFILE: PublicPlayerProfile = {
  achievements: [
    {
      code: "first_goal",
      description: "Marque um gol.",
      iconKey: "first_goal",
      isUnlocked: true,
      name: "Primeiro gol",
      unlockedAt: "2026-01-10T12:00:00.000Z",
    },
  ],
  avatar: completeAvatar3dConfig({ shirtNumber: 7 }),
  club: CLUB,
  clubTitles: [
    { competitionName: "Liga", competitionType: "league", titlesCount: 2 },
    { competitionName: "Copa do Brasil", competitionType: "cup", titlesCount: 1 },
  ],
  id: "player-id",
  isDeleted: false,
  level: { iconUrl: "level-5", id: 5, name: "Sub-14" },
  name: "Canhotinha10",
  rankingPlacements: { hour: [{ placement: 2, timesCount: 3 }], round: [], season: [{ placement: 1, timesCount: 1 }] },
  seasonPlacements: [{ placement: 1, seasonName: "2025/2026" }],
  stats: {
    firstMatchAt: "2026-01-02T01:00:00.000Z",
    freeKick: { attempts: 0, goals: 0 },
    hourGoals: 0,
    penalty: { attempts: 41, goals: 34 },
    rankingPosition: 12,
    roundGoals: 6,
    seasonGoals: 1200,
    totalGoals: 2100,
    trail: { attempts: 9, goals: 3 },
  },
  transfers: [
    {
      fromClub: { id: "old-club-id", logoUrl: null, name: "Boreal" },
      toClub: { id: "club-id", logoUrl: CLUB.logoUrl, name: CLUB.name },
      transferredAt: "2026-01-15T22:00:00.000Z",
    },
  ],
};

test("maps the profile of the API to the one of the screen", () => {
  assert.deepEqual(toPlayerProfileData(PROFILE), {
    achievements: [
      {
        code: "first_goal",
        description: "Marque um gol.",
        iconKey: "first_goal",
        isUnlocked: true,
        name: "Primeiro gol",
        statusText: "Desbloqueada em 10 de janeiro de 2026",
      },
    ],
    avatar3dConfig: PROFILE.avatar,
    avatar3dKit: DEFAULT_CLUB_KIT,
    clubId: "club-id",
    clubImageUrl: "https://crests.test/club.png",
    clubName: "Aurora Paulista",
    clubRoleLabel: "capitão",
    conversionMetrics: [
      { convertedGoals: 34, label: "Pênalti", totalTries: 41 },
      { convertedGoals: 0, label: "Falta", totalTries: 0 },
      { convertedGoals: 3, label: "Tiki-taka", totalTries: 9 },
    ],
    honors: {
      clubTitles: [
        { color: "#d4a017", competitionName: "Liga", titlesCount: 2 },
        { color: "#1f9d55", competitionName: "Copa do Brasil", titlesCount: 1 },
      ],
      individualSeasonTopFinishes: [{ placement: 1, seasonLabel: "2025/2026" }],
      rankingHistory: {
        topHora: [{ placement: 2, totalTimes: 3 }],
        topRodada: [],
        topTemporada: [{ placement: 1, totalTimes: 1 }],
      },
      transferHistory: [
        {
          arrivedClub: { id: "club-id", imageUrl: "https://crests.test/club.png", name: "Aurora Paulista" },
          movedAt: "15/01/2026, 19:00",
          previousClub: { id: "old-club-id", imageUrl: undefined, name: "Boreal" },
        },
      ],
    },
    isCaptain: true,
    isDeleted: false,
    kickSummaryStats: [
      { label: "Gols", value: "2.100" },
      { label: "Temporada", value: "1.200" },
      { label: "Rodada", value: "6" },
      { label: "Hora", value: "0" },
      // 22:00 of the day before in Brasília
      { label: "Estreia", value: "01/01/2026" },
    ],
    level: { iconImageUrl: undefined, name: "Sub-14", number: 5 },
    overallTopRank: 12,
    playerName: "Canhotinha10",
  });
});

test("the avatar wears the kit of the club, or the default one", () => {
  const kit = { ...DEFAULT_CLUB_KIT, socks: { bandColor: "#ffffff", color: "#112233" } };

  assert.deepEqual(toPlayerProfileData({ ...PROFILE, club: { ...CLUB, kit } }).avatar3dKit, { ...kit, crestUrl: CLUB.logoUrl });
  assert.equal(toPlayerProfileData({ ...PROFILE, club: null }).avatar3dKit, DEFAULT_CLUB_KIT);
});

test("shows only the roles that the screen knows", () => {
  const cases: [string, string | undefined][] = [
    ["president", "presidente"],
    ["vice_president", "vice-presidente"],
    ["director", "diretor"],
    ["player", undefined],
    ["new_role", undefined],
  ];

  for (const [role, clubRoleLabel] of cases) {
    const profileData = toPlayerProfileData({ ...PROFILE, club: { ...CLUB, role } });

    assert.deepEqual([profileData.clubRoleLabel, profileData.isCaptain], [clubRoleLabel, false]);
  }
});

test("a player without a club, a season, a round, a match or a position", () => {
  const stats = { ...PROFILE.stats, firstMatchAt: null, rankingPosition: null, roundGoals: null, seasonGoals: null };
  const profileData = toPlayerProfileData({ ...PROFILE, club: null, stats });

  assert.deepEqual(
    [profileData.clubId, profileData.clubImageUrl, profileData.clubName, profileData.clubRoleLabel, profileData.isCaptain],
    [undefined, undefined, null, undefined, false],
  );
  assert.equal(profileData.overallTopRank, undefined);
  assert.deepEqual(profileData.kickSummaryStats.map(({ value }) => value), ["2.100", "–", "–", "0", "–"]);
});

test("only an http(s) address is an image", () => {
  const profileData = toPlayerProfileData({ ...PROFILE, club: { ...CLUB, logoUrl: "javascript:alert(1)" } });

  assert.equal(profileData.clubImageUrl, undefined);
});

test("the address of a player cannot leave the screen of the players", () => {
  assert.equal(getPlayerHref("player-id"), "/jogadores/player-id#jogador");
  assert.equal(getPlayerHref("../perfil?a=b"), "/jogadores/..%2Fperfil%3Fa%3Db#jogador");
});
