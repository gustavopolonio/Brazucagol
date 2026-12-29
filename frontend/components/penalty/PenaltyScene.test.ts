import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import { INITIAL_GAMEPLAY_STATE, useGameplayStore, type GameplayState } from "../../stores/gameplayStore.ts";
import type { KickChoice } from "./kickChoice.ts";
import { KICK_ACTIONS, type KickActionId } from "./penaltyKickTypes.ts";
import { advancePenaltySequence, INITIAL_PENALTY_SEQUENCE, type PenaltySequence } from "./penaltySequence.ts";

type TestGlobal = {
  document?: unknown;
  testGetGameplayState?: () => GameplayState;
  testSequence?: PenaltySequence;
};

const testGlobal = globalThis as unknown as TestGlobal;
testGlobal.testGetGameplayState = useGameplayStore.getState;

// The scene is the real one, down to the HTML, without what needs a browser: the portal, the 3D and the clock.
registerComponentLoader({
  "react-dom": "export const createPortal = (children) => children;",
  "./scene/PenaltyCanvas": "export const PenaltyCanvas = () => null;",
  "./usePenaltySequence": "export const usePenaltySequence = () => ({ sequence: globalThis.testSequence });",
  // When it renders to HTML, the real hook of the store only gives the initial state.
  "@/stores/gameplayStore": "export const useGameplayStore = (selector) => selector(globalThis.testGetGameplayState());",
});
const { KickChoicePanel } = await import("./KickChoicePanel.tsx");
const { PenaltyScene } = await import("./PenaltyScene.tsx");

const NOW = Date.UTC(2026, 0, 1);
const KICK_ACTION_IDS: KickActionId[] = ["penalty", "free_kick"];
const DIRECTION_LABELS = ["Esquerda", "Meio", "Direita"];
const HIDDEN_ON_LOW_SCREENS = "[@media(max-height:480px)]:hidden";

/** What the player sees and can press while he chooses. */
function readPanel(html: string) {
  const [, statusAttributes, statusText] = /<p([^>]*role="status"[^>]*)>([^<]*)<\/p>/.exec(html) ?? [];
  const buttons = Array.from(html.matchAll(/<button([^>]*)>(.*?)<\/button>/g), ([, attributes, content]) => ({
    isDisabled: attributes.includes(' disabled=""'),
    isHighlighted: /[" ]border-white[" ]/.test(attributes),
    label: content.replace(/<[^>]*>/g, ""),
  })).filter(({ label }) => DIRECTION_LABELS.includes(label));

  return {
    disabledLabels: buttons.filter(({ isDisabled }) => isDisabled).map(({ label }) => label),
    highlightedLabels: buttons.filter(({ isHighlighted }) => isHighlighted).map(({ label }) => label),
    isStatusHiddenOnLowScreens: statusAttributes?.includes(HIDDEN_ON_LOW_SCREENS),
    labels: buttons.map(({ label }) => label),
    statusText,
  };
}

const FREE_PANEL = { disabledLabels: [], highlightedLabels: [], isStatusHiddenOnLowScreens: true, labels: DIRECTION_LABELS, statusText: "Escolha o canto" };
const CHOSEN_PANEL = { ...FREE_PANEL, disabledLabels: DIRECTION_LABELS, highlightedLabels: ["Meio"] };

function getLockedPanel(statusText: string) {
  return { ...FREE_PANEL, disabledLabels: DIRECTION_LABELS, isStatusHiddenOnLowScreens: false, statusText };
}

function renderPanel(actionId: KickActionId, kickChoice: KickChoice, selectedKickTypeId: string | null = null) {
  const { kickTypes } = KICK_ACTIONS[actionId];
  return readPanel(renderToStaticMarkup(createElement(KickChoicePanel, { ...kickChoice, kickTypes, onChoose: () => {}, selectedKickTypeId })));
}

/** The whole scene, waiting for the choice or for the answer to it, with the current state of the store. */
function renderScene(actionId: KickActionId, chosenKickTypeId: string | null = null) {
  const choosing = advancePenaltySequence({ ...INITIAL_PENALTY_SEQUENCE, actionId }, { type: "sceneReady", kickMoments: {} });
  testGlobal.testSequence = chosenKickTypeId === null ? choosing : advancePenaltySequence(choosing, { type: "kickChosen", kickTypeId: chosenKickTypeId });
  return readPanel(renderToStaticMarkup(createElement(PenaltyScene, { actionId, onClose: () => {} })));
}

function getMiddleKickTypeId(actionId: KickActionId): string {
  const middleKickType = KICK_ACTIONS[actionId].kickTypes.find(({ direction }) => direction === "center");
  assert.ok(middleKickType);
  return middleKickType.id;
}

function setCooldown(actionId: KickActionId, seconds: number) {
  useGameplayStore.setState({ cooldownDeadlines: { free_kick: NOW, penalty: NOW, trail: NOW, [actionId]: NOW + seconds * 1000 } });
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  useGameplayStore.setState(INITIAL_GAMEPLAY_STATE, true);
  testGlobal.document = { body: null };
});

afterEach(() => {
  mock.timers.reset();
  delete testGlobal.document;
  delete testGlobal.testSequence;
});

for (const actionId of KICK_ACTION_IDS) {
  const otherActionId = actionId === "penalty" ? "free_kick" : "penalty";

  test(`panel, ${actionId}: the text and the buttons are the ones of the choice`, () => {
    const timedText = "Aguarde 1:35 para tentar de novo.";
    const untimedText = "Aguarde para tentar de novo.";
    assert.deepEqual(renderPanel(actionId, { cooldownText: null, isLocked: false }), FREE_PANEL);
    assert.deepEqual(renderPanel(actionId, { cooldownText: timedText, isLocked: true }), getLockedPanel(timedText));
    assert.deepEqual(renderPanel(actionId, { cooldownText: untimedText, isLocked: true }), getLockedPanel(untimedText));
    assert.deepEqual(renderPanel(actionId, { cooldownText: null, isLocked: true }, getMiddleKickTypeId(actionId)), CHOSEN_PANEL);
  });

  test(`scene, ${actionId}: the buttons are free when nothing used the action`, () => {
    assert.deepEqual(renderScene(actionId), FREE_PANEL);
  });

  test(`scene, ${actionId}: its cooldown disables the buttons and shows the time, until the deadline`, () => {
    setCooldown(actionId, 95);
    assert.deepEqual(renderScene(actionId), getLockedPanel("Aguarde 1:35 para tentar de novo."));
    mock.timers.setTime(NOW + 94_999);
    assert.deepEqual(renderScene(actionId), getLockedPanel("Aguarde 0:01 para tentar de novo."));
    mock.timers.setTime(NOW + 95_000);
    assert.deepEqual(renderScene(actionId), FREE_PANEL);
  });

  test(`scene, ${actionId}: an action that was just used disables the buttons without a time`, () => {
    useGameplayStore.setState({ usedActionTypes: [actionId] });
    assert.deepEqual(renderScene(actionId), getLockedPanel("Aguarde para tentar de novo."));
  });

  test(`scene, ${actionId}: the choice that was made stays, whatever happens to the cooldown`, () => {
    const middleKickTypeId = getMiddleKickTypeId(actionId);
    assert.deepEqual(renderScene(actionId, middleKickTypeId), CHOSEN_PANEL);
    setCooldown(actionId, 95);
    assert.deepEqual(renderScene(actionId, middleKickTypeId), CHOSEN_PANEL);
    useGameplayStore.setState({ usedActionTypes: [actionId] });
    assert.deepEqual(renderScene(actionId, middleKickTypeId), CHOSEN_PANEL);
  });

  test(`scene, ${actionId}: the other action does not disable the buttons`, () => {
    setCooldown(otherActionId, 95);
    useGameplayStore.setState({ usedActionTypes: [otherActionId, "trail"] });
    assert.deepEqual(renderScene(actionId), FREE_PANEL);
  });
}
