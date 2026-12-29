import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { ManualGoalActionType } from "../../lib/socket-events.ts";
import { INITIAL_GAMEPLAY_STATE, useGameplayStore, type GameplayState } from "../../stores/gameplayStore.ts";
import type { KickChoice } from "./kickChoice.ts";

type TestGlobal = { testGetGameplayState?: () => GameplayState };

(globalThis as unknown as TestGlobal).testGetGameplayState = useGameplayStore.getState;

registerComponentLoader({
  // When it renders to HTML, the real hook of the store only gives the initial state.
  "@/stores/gameplayStore": "export const useGameplayStore = (selector) => selector(globalThis.testGetGameplayState());",
});
const { useKickChoice } = await import("./useKickChoice.ts");

const ACTION_IDS: ManualGoalActionType[] = ["penalty", "free_kick", "trail"];
const NOW = Date.UTC(2026, 0, 1);

/** What the hook gives to the scene, with the current state of the store. */
function renderKickChoice(actionId: ManualGoalActionType, hasChosen = false): KickChoice {
  function Scene() {
    return JSON.stringify(useKickChoice(actionId, hasChosen));
  }
  return JSON.parse(renderToStaticMarkup(createElement(Scene)).replaceAll("&quot;", '"'));
}

function setCooldown(actionId: ManualGoalActionType, seconds: number) {
  const cooldownDeadlines = { free_kick: NOW, penalty: NOW, trail: NOW, [actionId]: NOW + seconds * 1000 };
  useGameplayStore.setState({ cooldownDeadlines });
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: NOW });
  useGameplayStore.setState(INITIAL_GAMEPLAY_STATE, true);
});

for (const actionId of ACTION_IDS) {
  const [otherActionId, thirdActionId] = ACTION_IDS.filter((otherId) => otherId !== actionId);

  test(`hook, ${actionId}: its cooldown locks the choice until the deadline`, () => {
    setCooldown(actionId, 95);
    assert.deepEqual(renderKickChoice(actionId), { cooldownText: "Aguarde 1:35 para tentar de novo.", isLocked: true });
    mock.timers.setTime(NOW + 94_999);
    assert.deepEqual(renderKickChoice(actionId), { cooldownText: "Aguarde 0:01 para tentar de novo.", isLocked: true });
    mock.timers.setTime(NOW + 95_000);
    assert.deepEqual(renderKickChoice(actionId), { cooldownText: null, isLocked: false });
  });

  test(`hook, ${actionId}: an action that was just used locks the choice without a time`, () => {
    useGameplayStore.setState({ usedActionTypes: [actionId] });
    assert.deepEqual(renderKickChoice(actionId), { cooldownText: "Aguarde para tentar de novo.", isLocked: true });
  });

  test(`hook, ${actionId}: the choice that was made stays, whatever happens to the cooldown`, () => {
    assert.deepEqual(renderKickChoice(actionId, true), { cooldownText: null, isLocked: true });
    useGameplayStore.setState({ usedActionTypes: [actionId] });
    assert.deepEqual(renderKickChoice(actionId, true), { cooldownText: null, isLocked: true });
    useGameplayStore.setState({ usedActionTypes: [] });
    setCooldown(actionId, 95);
    assert.deepEqual(renderKickChoice(actionId, true), { cooldownText: null, isLocked: true });
  });

  test(`hook, ${actionId}: the other actions do not lock this one`, () => {
    setCooldown(otherActionId, 95);
    useGameplayStore.setState({ usedActionTypes: [otherActionId, thirdActionId] });
    assert.deepEqual(renderKickChoice(actionId), { cooldownText: null, isLocked: false });
  });

  test(`hook, ${actionId}: an action that is unavailable without a cooldown does not lock the choice`, () => {
    // Mock data, or nothing loaded yet.
    assert.deepEqual(renderKickChoice(actionId), { cooldownText: null, isLocked: false });
    setCooldown(actionId, 0);
    useGameplayStore.setState({ currentMatch: null, guardedActionType: actionId, isCooldownCurrent: false, pendingActionType: otherActionId });
    assert.deepEqual(renderKickChoice(actionId), { cooldownText: null, isLocked: false });
  });
}
