import assert from "node:assert/strict";
import { test } from "node:test";

import type { RoundMatch } from "@/components/rounds/rounds-data";
import type { ClubDetails, ClubMember } from "@/lib/clubs-api";
import type { Standing } from "@/lib/competitions-api";

import {
  canSeeClubItems,
  findClubStanding,
  getClubHref,
  toClubMemberRows,
  toClubResults,
  toClubSummary,
} from "./club-view.ts";

const CLUB: ClubDetails = {
  division: { name: "Série A", number: 1 },
  id: "club-id",
  logoUrl: "https://crests.test/club.png",
  membersCount: 3,
  name: "Aurora Paulista",
  primaryColor: "#112233",
  region: "SP",
  resources: { coins: 1500, vipsCount: 2 },
  secondaryColor: "#FFF",
  stadium: null,
};

const MATCH: RoundMatch = {
  awayClub: { id: "other-id", name: "Serra Azul" },
  awayScore: 1,
  competition: { accentEnd: "", accentStart: "", id: "league-id", name: "Liga", stageLabel: "Rodada 1", textColor: "" },
  homeClub: { id: "club-id", name: "Aurora Paulista" },
  homeScore: 3,
  id: "match-id",
  kickoffAt: new Date("2026-12-12T22:00:00.000Z"),
  status: "finished",
};

function createMatchOfDay(day: number, match: Partial<RoundMatch>): RoundMatch {
  return { ...MATCH, id: `match-${day}`, kickoffAt: new Date(Date.UTC(2026, 11, day, 22)), ...match };
}

test("the address of a club is always one inside /clubes", () => {
  assert.equal(getClubHref("club-id"), "/clubes/club-id#clube");
  assert.equal(getClubHref("../perfil?a=b"), "/clubes/..%2Fperfil%3Fa%3Db#clube");
});

test("maps the club of the API to the one of the screen", () => {
  assert.deepEqual(toClubSummary(CLUB), {
    colors: ["#112233", "#FFF"],
    division: { name: "Série A", number: 1 },
    id: "club-id",
    imageUrl: "https://crests.test/club.png",
    membersCount: 3,
    name: "Aurora Paulista",
    region: "SP",
    resources: { coins: 1500, vipsCount: 2 },
    stadium: null,
  });
});

test("only uses the colors and the crest that are safe", () => {
  const club = toClubSummary({
    ...CLUB,
    logoUrl: "javascript:alert(1)",
    primaryColor: "url(https://tracker.test/pixel.png)",
    secondaryColor: "#ffffff; position: fixed",
  });

  assert.deepEqual(club.colors, []);
  assert.equal(club.imageUrl, undefined);
});

test("orders the members by role, and then keeps the order of the API", () => {
  const members: ClubMember[] = (["player", "captain", "player", "president", "vice_president", "director"] as const).map(
    (role, memberIndex) => ({ id: `player-${memberIndex}`, levelIconUrl: null, name: "Craque", role }),
  );

  assert.deepEqual(
    toClubMemberRows(members, []).map(({ id }) => id),
    ["player-3", "player-4", "player-5", "player-1", "player-0", "player-2"],
  );
});

test("finds the number of the level by its icon, only when one level has it", () => {
  const level = { name: "Nível", requiredTotalGoals: 0 };
  const levels = [
    { ...level, iconUrl: "https://icons.test/1.png", id: 1 },
    { ...level, iconUrl: "level-2", id: 2 },
    { ...level, iconUrl: "same-icon", id: 3 },
    { ...level, iconUrl: "same-icon", id: 4 },
  ];
  const members = ["https://icons.test/1.png", "level-2", "same-icon", "unknown-icon", null].map(
    (levelIconUrl): ClubMember => ({ id: "player-id", levelIconUrl, name: "Craque", role: "player" }),
  );

  assert.deepEqual(
    toClubMemberRows(members, levels).map(({ levelIconUrl, levelNumber }) => [levelIconUrl, levelNumber]),
    [
      ["https://icons.test/1.png", 1],
      [undefined, 2],
      [undefined, null],
      [undefined, null],
      [undefined, null],
    ],
  );
});

test("only who manages the club sees its items", () => {
  const roles = ["president", "vice_president", "director", "captain", "player", "new_role", null];

  assert.deepEqual(roles.map(canSeeClubItems), [true, true, true, false, false, false, false]);
});

test("shows a match from the side of the club", () => {
  const expectedResult = {
    competitionName: "Liga",
    date: MATCH.kickoffAt,
    goalsAgainst: 1,
    goalsFor: 3,
    id: "match-id",
    isAtHome: true,
    isDecidedByCoinFlip: false,
    opponent: MATCH.awayClub,
    outcome: "win",
    stageLabel: "Rodada 1",
  };

  assert.deepEqual(toClubResults([MATCH], "club-id"), [expectedResult]);
  assert.deepEqual(toClubResults([MATCH], "other-id"), [
    {
      ...expectedResult,
      goalsAgainst: 3,
      goalsFor: 1,
      isAtHome: false,
      opponent: MATCH.homeClub,
      outcome: "defeat",
    },
  ]);
  assert.deepEqual(toClubResults([MATCH], "third-id"), []);
});

test("a draw of a cup has a winner, and a match in progress has no outcome", () => {
  const draw = { ...MATCH, awayScore: 2, homeScore: 2 };
  const getOutcome = (match: RoundMatch) =>
    toClubResults([match], "club-id").map(({ isDecidedByCoinFlip, outcome }) => [outcome, isDecidedByCoinFlip])[0];

  assert.deepEqual(getOutcome(draw), ["draw", false]);
  assert.deepEqual(getOutcome({ ...draw, winnerClubId: "club-id" }), ["win", true]);
  assert.deepEqual(getOutcome({ ...draw, winnerClubId: "other-id" }), ["defeat", true]);
  assert.deepEqual(getOutcome({ ...MATCH, winnerClubId: "club-id" }), ["win", false]);
  assert.deepEqual(getOutcome({ ...MATCH, status: "live" }), [null, false]);
});

test("lists the five latest matches that have started, from the newest to the oldest", () => {
  const matches = [
    createMatchOfDay(1, {}),
    createMatchOfDay(2, {}),
    createMatchOfDay(5, {}),
    createMatchOfDay(3, {}),
    createMatchOfDay(4, {}),
    createMatchOfDay(6, { status: "live" }),
    createMatchOfDay(7, { status: "scheduled" }),
  ];

  assert.deepEqual(
    toClubResults(matches, "club-id").map(({ id }) => id),
    ["match-6", "match-5", "match-4", "match-3", "match-2"],
  );
});

test("finds the club in the divisions of the league", () => {
  const standing: Standing = {
    clubId: "club-id",
    clubLogoUrl: null,
    clubName: "Aurora Paulista",
    defeats: 1,
    draws: 2,
    goalsAgainst: 10,
    goalsFor: 14,
    matchesPlayed: 6,
    points: 11,
    position: 4,
    wins: 3,
  };
  const divisions = [
    { name: "Série A", number: 1, standings: [{ ...standing, clubId: "other-id" }] },
    { name: "Série B", number: 2, standings: [standing] },
  ];

  assert.deepEqual(findClubStanding(divisions, "club-id"), {
    defeats: 1,
    divisionName: "Série B",
    draws: 2,
    points: 11,
    position: 4,
    wins: 3,
  });
  assert.equal(findClubStanding(divisions, "third-id"), null);
});
