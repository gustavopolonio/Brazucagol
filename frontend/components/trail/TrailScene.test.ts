import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import { advanceTrailSequence, INITIAL_TRAIL_SEQUENCE, type TrailSequence, type TrailSequenceEvent } from "./trailSequence.ts";

type TestGlobal = { document?: unknown; testSequence?: TrailSequence };

const testGlobal = globalThis as unknown as TestGlobal;

// The scene is the real one, down to the HTML, without what needs a browser: the portal, the clock and the images.
registerComponentLoader({
  "react-dom": "export const createPortal = (children) => children;",
  "next/image": `export default ({ alt, src }) => ({ $$typeof: Symbol.for("react.transitional.element"), type: "img", key: null, props: { alt, src }, _store: {} });`,
  "./useTrailResult": "export const useTrailResult = () => null;",
  "./useTrailSequence": "export const useTrailSequence = () => ({ sequence: globalThis.testSequence });",
});
const { TrailScene } = await import("./TrailScene.tsx");
testGlobal.document = { body: null };

const CREST_IMAGE_URL = "https://example.com/crest.png";
const STARTED: TrailSequenceEvent = { type: "started" };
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
const ALL_CORRECT = [STARTED, GOAL, pick("defence-1"), PASSED, pick("midfield-2"), PASSED, pick("attack-3"), PASSED];

function getNoGoal(wrongStepDraw: number): TrailSequenceEvent {
  return { type: "resultReceived", isGoal: false, wrongStepDraw };
}

test("before the start: a named dialog with the board, where only the start and the close buttons work", () => {
  const { buttonNames, enabledNames, html, resultText } = render([]);
  assert.match(html, /aria-label="Jogada de tiki-taka" aria-modal="true"/);
  assert.deepEqual(enabledNames, [CLOSE_NAME, "Começar jogada"]);
  assert.deepEqual(buttonNames.filter((name) => name.includes("peça")), [
    "Zaga, peça 1 de 4", "Zaga, peça 2 de 4", "Zaga, peça 3 de 4", "Zaga, peça 4 de 4",
    "Meio, peça 1 de 3", "Meio, peça 2 de 3", "Meio, peça 3 de 3",
    "Ataque, peça 1 de 3", "Ataque, peça 2 de 3", "Ataque, peça 3 de 3",
  ]);
  for (const label of ["Zaga", "Meio · 3 faixas", "Ataque"]) assert.ok(html.includes(`>${label}</span>`), label);
  assert.equal(resultText, undefined);
});

test("while it waits for the server, nothing can be picked", () => {
  const { enabledNames, statusText } = render([STARTED]);
  assert.deepEqual(enabledNames, [CLOSE_NAME]);
  assert.equal(statusText, "Entrando em campo...");
});

test("each step asks for one of its pieces, and only they can be picked", () => {
  const steps = [render([STARTED, GOAL]), render(ALL_CORRECT.slice(0, 4)), render(ALL_CORRECT.slice(0, 6))];
  assert.deepEqual(steps.map(({ statusText }) => statusText), [
    "Sua vez: escolha uma peça na zaga",
    "Sua vez: escolha uma peça no meio",
    "Sua vez: escolha uma peça no ataque",
  ]);
  assert.deepEqual(steps.map(({ enabledNames }) => enabledNames.slice(1).map((name) => name.split(",")[0])), [
    ["Zaga", "Zaga", "Zaga", "Zaga"], ["Meio", "Meio", "Meio"], ["Ataque", "Ataque", "Ataque"],
  ]);
  assert.ok(steps[1].buttonNames.includes("Zaga, peça 1 de 4, escolhida: certa"));
});

test("a goal and a miss look the same until the ball gets to the piece", () => {
  const events = [STARTED, getNoGoal(0), pick("defence-1")];
  assert.equal(render(events).html, render([STARTED, GOAL, pick("defence-1")]).html);
  assert.ok(render(events).buttonNames.includes("Zaga, peça 1 de 4, escolhida"));
  assert.ok(render([...events, PASSED]).buttonNames.includes("Zaga, peça 1 de 4, escolhida: errada"));
});

test("the result has the words of the action bar, and only after the ball stops", () => {
  const goal = render([...ALL_CORRECT, { type: "phaseEnded", phase: "shot" }]);
  assert.deepEqual([goal.resultText, goal.statusText], ["GOL de tiki-taka!", "Bola na rede!"]);
  assert.equal(render(ALL_CORRECT).resultText, undefined);

  const cutMove = render([STARTED, getNoGoal(0), pick("defence-1"), PASSED, { type: "phaseEnded", phase: "lost" }]);
  assert.deepEqual([cutMove.resultText, cutMove.statusText], ["Não foi gol desta vez.", "A marcação cortou a jogada."]);

  const savedShot = render([STARTED, getNoGoal(0.9), ...ALL_CORRECT.slice(2), { type: "phaseEnded", phase: "shot" }]);
  assert.deepEqual([savedShot.resultText, savedShot.statusText], ["Não foi gol desta vez.", "O goleiro defendeu."]);
});

test("a failure is an alert that can only be closed", () => {
  const neutralText = "Não foi possível fazer a jogada agora. Tente novamente.";
  const failed = render([STARTED, { type: "resultFailed" }]);
  assert.deepEqual([failed.alertText, failed.enabledNames], [neutralText, ["Fechar"]]);
  assert.equal(render([STARTED, { type: "resultFailed", failureText: "Aguarde 1:35 para tentar de novo." }]).alertText, "Aguarde 1:35 para tentar de novo.");
});

test("the pieces have the crest of the club, or a shield", () => {
  assert.equal(render([], CREST_IMAGE_URL).crestCount, 10);
  assert.equal(render([]).crestCount, 0);
  assert.equal(render([]).html.split("lucide-shield").length - 1, 10);
});
