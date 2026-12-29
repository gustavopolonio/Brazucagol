import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import { INITIAL_GAMEPLAY_STATE, useGameplayStore, type GameplayState } from "../../stores/gameplayStore.ts";
import { advanceTrailSequence, INITIAL_TRAIL_SEQUENCE, type TrailSequence, type TrailSequenceEvent } from "./trailSequence.ts";

type TestGlobal = { document?: unknown; testGetGameplayState?: () => GameplayState; testSequence?: TrailSequence };

const testGlobal = globalThis as unknown as TestGlobal;
testGlobal.testGetGameplayState = useGameplayStore.getState;

// The scene is the real one, down to the HTML, without what needs a browser: the portal, the clock and the images.
registerComponentLoader({
  "react-dom": "export const createPortal = (children) => children;",
  "next/image": `export default ({ alt, src }) => ({ $$typeof: Symbol.for("react.transitional.element"), type: "img", key: null, props: { alt, src }, _store: {} });`,
  "./useTrailResult": "export const useTrailResult = () => null;",
  // When it renders to HTML, the real hook of the store only gives the initial state.
  "@/stores/gameplayStore": "export const useGameplayStore = (selector) => selector(globalThis.testGetGameplayState());",
  "./useTrailSequence": "export const useTrailSequence = () => ({ sequence: globalThis.testSequence });",
});
const { TrailScene } = await import("./TrailScene.tsx");
testGlobal.document = { body: null };

const CREST_IMAGE_URL = "https://example.com/crest.png";
const NOW = Date.UTC(2026, 0, 1);
const NO_RETURN_TEXT = "Ao escolher a primeira peça, a jogada começa e não pode ser cancelada.";
const PASSED: TrailSequenceEvent = { type: "phaseEnded", phase: "passing" };

function pick(pieceId: string): TrailSequenceEvent {
  return { type: "piecePicked", pieceId };
}

function render(events: TrailSequenceEvent[], crestImageUrl?: string) {
  testGlobal.testSequence = events.reduce(advanceTrailSequence, INITIAL_TRAIL_SEQUENCE);
  const html = renderToStaticMarkup(createElement(TrailScene, { crestImageUrl, onClose: () => {} }));
  const buttons = Array.from(html.matchAll(/<button([^>]*)>(.*?)<\/button>/g), ([, attributes, content]) => ({
    isDisabled: attributes.includes(' disabled=""'),
    name: /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? content.replace(/<[^>]*>/g, ""),
  }));

  return {
    alertText: /role="alert"><p[^>]*>([^<]*)</.exec(html)?.[1],
    buttonNames: buttons.map(({ name }) => name),
    crestCount: html.split(`src="${CREST_IMAGE_URL}"`).length - 1,
    enabledNames: buttons.filter(({ isDisabled }) => !isDisabled).map(({ name }) => name),
    html,
    resultText: /aria-live="assertive"[^>]*>(?:<p[^>]*>([^<]*)<)?/.exec(html)?.[1],
    statusText: /role="status">([^<]*)</.exec(html)?.[1],
  };
}

const CLOSE_NAME = "Fechar tiki-taka";
const GOAL: TrailSequenceEvent = { type: "resultReceived", isGoal: true, wrongStepDraw: 0 };
const ALL_CORRECT = [pick("defence-1"), GOAL, PASSED, pick("midfield-2"), PASSED, pick("attack-3"), PASSED];

const DEFENCE_NAMES = ["Zaga, peça 1 de 4", "Zaga, peça 2 de 4", "Zaga, peça 3 de 4", "Zaga, peça 4 de 4"];

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: NOW });
  useGameplayStore.setState(INITIAL_GAMEPLAY_STATE, true);
});

function setTrailCooldown(seconds: number) {
  useGameplayStore.setState({ cooldownDeadlines: { free_kick: NOW, penalty: NOW, trail: NOW + seconds * 1000 } });
}

function getNoGoal(wrongStepDraw: number): TrailSequenceEvent {
  return { type: "resultReceived", isGoal: false, wrongStepDraw };
}

test("before the first pick: a named dialog with the board, that asks for a piece of the defence and says there is no way back", () => {
  const { buttonNames, enabledNames, html, resultText, statusText } = render([]);
  assert.match(html, /aria-label="Jogada de tiki-taka" aria-modal="true"/);
  assert.deepEqual(enabledNames, [CLOSE_NAME, ...DEFENCE_NAMES]);
  assert.deepEqual(buttonNames, [
    CLOSE_NAME, ...DEFENCE_NAMES,
    "Meio, peça 1 de 3", "Meio, peça 2 de 3", "Meio, peça 3 de 3",
    "Ataque, peça 1 de 3", "Ataque, peça 2 de 3", "Ataque, peça 3 de 3",
  ]);
  for (const label of ["Zaga", "Meio · 3 faixas", "Ataque"]) assert.ok(html.includes(`>${label}</span>`), label);
  assert.equal(statusText, "Sua vez: escolha uma peça na zaga");
  assert.equal(resultText, undefined);

  const descriptionId = /aria-describedby="([^"]*)"/.exec(html)?.[1];
  assert.ok(html.includes(`id="${descriptionId}">${NO_RETURN_TEXT}<`));
});

test("the cooldown of the trail locks the first pick and shows the time, until the deadline", () => {
  setTrailCooldown(95);
  const locked = render([]);
  assert.deepEqual(locked.enabledNames, [CLOSE_NAME]);
  assert.equal(locked.statusText, "Aguarde 1:35 para tentar de novo.");
  assert.ok(!locked.html.includes(NO_RETURN_TEXT));
  assert.ok(!locked.html.includes('data-trail-piece="selectable"'));

  mock.timers.setTime(NOW + 94_999);
  assert.equal(render([]).statusText, "Aguarde 0:01 para tentar de novo.");
  mock.timers.setTime(NOW + 95_000);
  assert.deepEqual(render([]).enabledNames, [CLOSE_NAME, ...DEFENCE_NAMES]);
});

test("a trail that another tab just used locks the first pick without a time", () => {
  useGameplayStore.setState({ usedActionTypes: ["trail"] });
  const { enabledNames, statusText } = render([]);
  assert.deepEqual([enabledNames, statusText], [[CLOSE_NAME], "Aguarde para tentar de novo."]);
});

test("the cooldowns of the kicks do not lock the trail", () => {
  useGameplayStore.setState({ cooldownDeadlines: { free_kick: NOW + 95_000, penalty: NOW + 95_000, trail: NOW }, usedActionTypes: ["penalty", "free_kick"] });
  assert.deepEqual(render([]).enabledNames, [CLOSE_NAME, ...DEFENCE_NAMES]);
});

test("while it waits for the server, nothing can be picked", () => {
  const { buttonNames, enabledNames, html, statusText } = render([pick("defence-2")]);
  assert.deepEqual(enabledNames, [CLOSE_NAME]);
  assert.ok(buttonNames.includes("Zaga, peça 2 de 4, escolhida"));
  assert.equal(statusText, "Começando a jogada...");
  assert.ok(!html.includes(NO_RETURN_TEXT));
});

test("each next step asks for one of its pieces, whatever the new cooldown is", () => {
  setTrailCooldown(600);
  useGameplayStore.setState({ usedActionTypes: ["trail"] });
  const steps = [render(ALL_CORRECT.slice(0, 3)), render(ALL_CORRECT.slice(0, 5))];
  assert.deepEqual(steps.map(({ statusText }) => statusText), ["Sua vez: escolha uma peça no meio", "Sua vez: escolha uma peça no ataque"]);
  assert.deepEqual(steps.map(({ enabledNames }) => enabledNames.slice(1).map((name) => name.split(",")[0])), [
    ["Meio", "Meio", "Meio"], ["Ataque", "Ataque", "Ataque"],
  ]);
  assert.ok(steps[0].buttonNames.includes("Zaga, peça 1 de 4, escolhida: certa"));
});

test("a goal and a miss look the same until the ball gets to the piece", () => {
  const events = [pick("defence-1"), getNoGoal(0)];
  assert.equal(render(events).html, render([pick("defence-1"), GOAL]).html);
  assert.ok(render(events).buttonNames.includes("Zaga, peça 1 de 4, escolhida"));
  assert.ok(render([...events, PASSED]).buttonNames.includes("Zaga, peça 1 de 4, escolhida: errada"));
});

test("the result has the words of the action bar, and only after the ball stops", () => {
  const goal = render([...ALL_CORRECT, { type: "phaseEnded", phase: "shot" }]);
  assert.deepEqual([goal.resultText, goal.statusText], ["GOL de tiki-taka!", "Bola na rede!"]);
  assert.equal(render(ALL_CORRECT).resultText, undefined);

  const cutMove = render([pick("defence-1"), getNoGoal(0), PASSED, { type: "phaseEnded", phase: "lost" }]);
  assert.deepEqual([cutMove.resultText, cutMove.statusText], ["Não foi gol desta vez.", "A marcação cortou a jogada."]);

  const savedShot = render([pick("defence-1"), getNoGoal(0.9), ...ALL_CORRECT.slice(2), { type: "phaseEnded", phase: "shot" }]);
  assert.deepEqual([savedShot.resultText, savedShot.statusText], ["Não foi gol desta vez.", "O goleiro defendeu."]);
});

test("a failure is an alert that can only be closed", () => {
  const neutralText = "Não foi possível fazer a jogada agora. Tente novamente.";
  const failed = render([pick("defence-1"), { type: "resultFailed" }]);
  assert.deepEqual([failed.alertText, failed.enabledNames], [neutralText, ["Fechar"]]);
  assert.equal(render([pick("defence-1"), { type: "resultFailed", failureText: "Aguarde 1:35 para tentar de novo." }]).alertText, "Aguarde 1:35 para tentar de novo.");
});

test("the pieces have the crest of the club, or a shield", () => {
  assert.equal(render([], CREST_IMAGE_URL).crestCount, 10);
  assert.equal(render([]).crestCount, 0);
  assert.equal(render([]).html.split("lucide-shield").length - 1, 10);
});
