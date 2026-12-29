import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, mock, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { INITIAL_GAMEPLAY_STATE, useGameplayStore, type GameplayState } from "../../stores/gameplayStore.ts";
import type { KickChoice } from "./kickChoice.ts";
import type { KickActionId } from "./penaltyKickTypes.ts";

type TestGlobal = { testGetGameplayState?: () => GameplayState };

// On the server, where this test renders, the hook of the store only gives its initial state. This one gives the current one.
const FAKE_STORE_MODULE = "data:text/javascript,export const useGameplayStore = () => globalThis.testGetGameplayState();";
(globalThis as unknown as TestGlobal).testGetGameplayState = useGameplayStore.getState;

// Node does not know the "@/" imports of the app.
const resolverSource = `
  export function resolve(specifier, context, nextResolve) {
    if (specifier === "@/stores/gameplayStore") return { url: ${JSON.stringify(FAKE_STORE_MODULE)}, shortCircuit: true };
    const isOfApp = context.parentURL?.startsWith(${JSON.stringify(new URL("../../", import.meta.url).href)}) && !context.parentURL.includes("/node_modules/");
    if (!isOfApp || !/^(@\\/|\\.)/.test(specifier)) return nextResolve(specifier, context);
    const url = specifier.startsWith("@/")
      ? new URL(specifier.slice(2), ${JSON.stringify(new URL("../../", import.meta.url).href)})
      : new URL(specifier, context.parentURL);
    if (!url.pathname.endsWith(".ts")) url.pathname += ".ts";
    return nextResolve(url.href, context);
  }
`;
register(`data:text/javascript,${encodeURIComponent(resolverSource)}`);
const { useKickChoice } = await import("./useKickChoice.ts");

const KICK_ACTION_IDS: KickActionId[] = ["penalty", "free_kick"];
const NOW = Date.UTC(2026, 0, 1);

/** What the hook gives to the scene, with the current state of the store. */
function renderKickChoice(actionId: KickActionId, hasChosen = false): KickChoice {
  function Scene() {
    return JSON.stringify(useKickChoice(actionId, hasChosen));
  }
  return JSON.parse(renderToStaticMarkup(createElement(Scene)).replaceAll("&quot;", '"'));
}

function setCooldown(actionId: KickActionId, seconds: number) {
  const cooldownDeadlines = { free_kick: NOW, penalty: NOW, trail: NOW, [actionId]: NOW + seconds * 1000 };
  useGameplayStore.setState({ cooldownDeadlines });
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: NOW });
  useGameplayStore.setState(INITIAL_GAMEPLAY_STATE, true);
});

for (const actionId of KICK_ACTION_IDS) {
  const otherActionId = actionId === "penalty" ? "free_kick" : "penalty";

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

  test(`hook, ${actionId}: the other action does not lock this one`, () => {
    setCooldown(otherActionId, 95);
    useGameplayStore.setState({ usedActionTypes: [otherActionId, "trail"] });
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
