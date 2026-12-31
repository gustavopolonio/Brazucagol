import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { createStoryLayers, getStoryTexts } from "./story-image.ts";
import { SMALL_VIDEO_SIZE } from "./story-video.ts";

/** What a canvas does when it is drawn. */
type CanvasBehavior = { drawImage?: () => void; fillText?: () => void; hasContext?: boolean };

const DRAWING = {
  backgroundUrl: "/background.png",
  crestUrl: undefined,
  texts: getStoryTexts({
    clubName: "Palmeiras",
    handle: "brazucagol",
    inviteLink: "https://app.test/?ref=23456789ABCD",
    level: { id: 39, name: null },
    name: "Craque",
    totalGoals: 10,
  }),
};

let canvases: HTMLCanvasElement[] = [];
/** The first one is of the background, and the second one is of the texts. */
let behaviors: CanvasBehavior[] = [];

function createCanvas(): HTMLCanvasElement {
  const { drawImage = () => {}, fillText = () => {}, hasContext = true } = behaviors[canvases.length] ?? {};
  const context = {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    drawImage,
    fillRect: () => {},
    fillText,
    measureText: () => ({ width: 100 }),
    setTransform: () => {},
  };
  const canvas = { getContext: () => (hasContext ? { ...context, canvas } : null), height: 150, width: 300 };
  canvases.push(canvas as unknown as HTMLCanvasElement);

  return canvases[canvases.length - 1];
}

/** Loads at once. */
class FakeImage {
  naturalHeight = 1254;
  naturalWidth = 1254;
  onload: (() => void) | null = null;

  set src(_source: string) {
    queueMicrotask(() => this.onload?.());
  }
}

const getSizes = () => canvases.map(({ height, width }) => [width, height]);

beforeEach(() => {
  canvases = [];
  behaviors = [];
  Object.assign(globalThis, {
    document: { body: {}, createElement: createCanvas },
    getComputedStyle: () => ({ fontFamily: "Arial" }),
    Image: FakeImage,
    window: { clearTimeout, setTimeout },
  });
});

test("the layers have the size of the video", async () => {
  const layers = await createStoryLayers(DRAWING, SMALL_VIDEO_SIZE);

  assert.deepEqual([layers.background, layers.texts], canvases);
  assert.deepEqual(getSizes(), [[720, 1280], [720, 1280]]);
});

for (const [name, failedLayer, failure] of [
  ["the background", 0, "drawImage"],
  ["the texts", 1, "fillText"],
] as const) {
  test(`gives the memory of both layers back when ${name} cannot be drawn`, async () => {
    const error = new Error("Cannot draw");
    let sizesBefore: number[][] = [];
    behaviors[failedLayer] = {
      [failure]: () => {
        sizesBefore = getSizes();
        throw error;
      },
    };

    // The same error, so that the screen knows that it failed.
    await assert.rejects(createStoryLayers(DRAWING, SMALL_VIDEO_SIZE), (rejection) => rejection === error);
    assert.deepEqual(sizesBefore, [[720, 1280], [720, 1280]]);
    assert.deepEqual(getSizes(), [[0, 0], [0, 0]]);
  });
}

test("gives the memory back when the browser has no room for another layer", async () => {
  for (const failedLayer of [0, 1]) {
    canvases = [];
    behaviors = [];
    behaviors[failedLayer] = { hasContext: false };

    await assert.rejects(createStoryLayers(DRAWING, SMALL_VIDEO_SIZE), /cannot draw/);
    assert.equal(canvases.length, failedLayer + 1);
    assert.ok(getSizes().every(([width, height]) => width === 0 && height === 0));
  }
});
