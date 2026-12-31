import assert from "node:assert/strict";
import { test } from "node:test";

import type { PlayerProfile } from "../../lib/player-profile-api.ts";
import { getShirtColor, getVipText, toHeaderSummary } from "./player-summary-view.ts";

const PROFILE: PlayerProfile = {
  club: null,
  id: "player-id",
  isVipActive: true,
  level: { iconUrl: "https://icons.test/5.png", id: 5, name: "Sub-14", nextLevelRequiredTotalGoals: 2800 },
  name: "Canhotinha10",
  seasonGoals: 1200,
  totalGoals: 2100,
  vipExpiresAt: new Date("2027-01-05T02:30:00.000Z"),
};

test("the header shows the level, the goals, and the progress to the next level", () => {
  assert.deepEqual(toHeaderSummary({ coins: 42_800, playerLevel: 5, profile: PROFILE, totalGoals: 2100 }), {
    goalsText: "2.100/2.800",
    levelIconImageUrl: "https://icons.test/5.png",
    levelText: "Sub-14 - 5",
    progressPercent: 75,
    stats: [
      { label: "Gols", value: "2.100" },
      { label: "Temporada", value: "1.200" },
      { label: "Moedas", value: "42.800" },
    ],
  });
});

test("the header shows a dash for what is not known yet", () => {
  assert.deepEqual(toHeaderSummary({ coins: null, playerLevel: null, profile: null, totalGoals: null }), {
    goalsText: "– gols",
    levelIconImageUrl: undefined,
    levelText: "Nível –",
    progressPercent: 0,
    stats: [
      { label: "Gols", value: "–" },
      { label: "Temporada", value: "–" },
      { label: "Moedas", value: "–" },
    ],
  });
});

test("the last level is complete, and a player without goals is not", () => {
  const lastLevel = { ...PROFILE.level, name: null, nextLevelRequiredTotalGoals: null };
  const lastLevelSummary = toHeaderSummary({
    coins: 0,
    playerLevel: 5,
    profile: { ...PROFILE, level: lastLevel, seasonGoals: null },
    totalGoals: 2100,
  });
  const { goalsText, levelText, progressPercent } = lastLevelSummary;
  assert.deepEqual([goalsText, levelText, progressPercent], ["2.100 gols", "Nível 5", 100]);
  assert.deepEqual(lastLevelSummary.stats.map(({ value }) => value), ["2.100", "–", "0"]);

  const newPlayer = toHeaderSummary({ coins: 0, playerLevel: 5, profile: PROFILE, totalGoals: 0 });
  assert.deepEqual([newPlayer.goalsText, newPlayer.progressPercent], ["0/2.800", 0]);
});

test("a new level does not get the name of the previous one while the profile is loaded again", () => {
  const { goalsText, levelIconImageUrl, levelText } = toHeaderSummary({
    coins: 0,
    playerLevel: 6,
    profile: PROFILE,
    totalGoals: 2800,
  });

  assert.deepEqual([goalsText, levelIconImageUrl, levelText], ["2.800 gols", undefined, "Nível 6"]);
});

test("the shirt has the color of the club, and nothing else that the server sends goes to the style", () => {
  const club = { id: "club-id", kit: null, logoUrl: null, name: "Aurora Paulista", role: null };

  assert.equal(getShirtColor({ club: { ...club, primaryColor: "#112233" } }), "#112233");

  for (const profile of [null, { club: null }, { club }, { club: { ...club, primaryColor: "url(https://tracker.test)" } }]) {
    assert.equal(getShirtColor(profile), "currentColor");
  }
});

test("tells when the VIP ends, in the time of Brasília", () => {
  // 02:30 UTC is still the day before in Brasília.
  assert.equal(getVipText({ failure: null, profile: PROFILE }), "VIP até 04/01/2027, 23:30 (Brasília)");
});

test("tells why there is no VIP to show", () => {
  const failure = { isSessionRefused: false, message: "Não foi possível falar com o servidor." };

  assert.equal(getVipText({ failure: null, profile: null }), "Carregando VIP...");
  assert.equal(getVipText({ failure, profile: null }), "VIP indisponível");
  assert.equal(getVipText({ failure: null, profile: { ...PROFILE, isVipActive: false } }), "Sem VIP ativo");
  assert.equal(
    getVipText({ failure: null, profile: { ...PROFILE, isVipActive: false, vipExpiresAt: null } }),
    "Sem VIP ativo",
  );
});
