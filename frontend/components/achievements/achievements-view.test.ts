import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getAchievementsProgress,
  getUnlockedAchievementName,
  getUnlockNoticeText,
  isAchievementUnlock,
  toAchievementItem,
} from "./achievements-view.ts";

const ACHIEVEMENT = {
  code: "first_goal",
  description: "Marque seu primeiro gol.",
  iconKey: "first_goal",
  isUnlocked: true,
  name: "Primeiro gol",
  // Still the day before in Brasília.
  unlockedAt: "2026-12-29T01:30:00.000Z",
};
const LOCKED_ACHIEVEMENT = { ...ACHIEVEMENT, isUnlocked: false, unlockedAt: null };

test("an unlocked achievement has its date in Brasília", () => {
  assert.deepEqual(toAchievementItem(ACHIEVEMENT), {
    code: "first_goal",
    description: "Marque seu primeiro gol.",
    iconKey: "first_goal",
    isUnlocked: true,
    name: "Primeiro gol",
    statusText: "Desbloqueada em 28 de dezembro de 2026",
  });
  assert.equal(toAchievementItem({ ...ACHIEVEMENT, unlockedAt: null }).statusText, "Desbloqueada");
});

test("a locked achievement says so", () => {
  assert.equal(toAchievementItem(LOCKED_ACHIEVEMENT).statusText, "Bloqueada");
});

test("counts the unlocked achievements", () => {
  const achievementItems = [ACHIEVEMENT, LOCKED_ACHIEVEMENT, LOCKED_ACHIEVEMENT, LOCKED_ACHIEVEMENT].map(toAchievementItem);

  assert.deepEqual(getAchievementsProgress(achievementItems), {
    progressPercent: 25,
    text: "1 de 4 conquistas desbloqueadas",
  });
  assert.equal(getAchievementsProgress([]).progressPercent, 0);
});

test("finds the notification of an unlocked achievement", () => {
  assert.equal(isAchievementUnlock({ payload: { name: "Artilheiro" }, type: "achievement_unlocked" }), true);

  for (const notification of [null, undefined, "text", {}, { type: "system" }]) {
    assert.equal(isAchievementUnlock(notification), false);
  }
});

test("the name of the unlocked achievement can be missing", () => {
  assert.equal(getUnlockedAchievementName({ payload: { name: "Artilheiro" } }), "Artilheiro");

  for (const notification of [null, {}, { payload: null }, { payload: {} }, { payload: { name: 1 } }, { payload: { name: "" } }]) {
    assert.equal(getUnlockedAchievementName(notification), null);
  }
});

test("the notice has the names of every unlocked achievement", () => {
  assert.equal(getUnlockNoticeText(["Artilheiro"]), "Conquista desbloqueada: Artilheiro");
  assert.equal(getUnlockNoticeText([null]), "Conquista desbloqueada");
  assert.equal(
    getUnlockNoticeText(["Artilheiro", null, "Nível 10"]),
    "3 conquistas desbloqueadas: Artilheiro, Nível 10",
  );
});
