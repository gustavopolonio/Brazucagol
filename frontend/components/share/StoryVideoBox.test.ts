import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { StoryPlayer } from "./share-view.ts";
import type { StoryFile } from "./story-file.ts";
import { getNextVideoState, type StoryVideoState } from "./story-video.ts";
import type { useStoryVideo } from "./useStoryVideo.ts";

// The box is the real one, without what records the video, which needs a browser.
registerComponentLoader({
  "@/components/share/StoryVideoRecorder": `
    export const StoryVideoRecorder = ({ attempt }) => \`[recorder \${attempt.size.width}]\`;
  `,
});
const { StoryVideoBox } = await import("./StoryVideoBox.tsx");

const PLAYER = { profile: { name: "Craque" } } as StoryPlayer;
const RECORDING = getNextVideoState({ status: "idle" }, { quality: "high", type: "start" });

function renderBox(state: StoryVideoState, values: Partial<ReturnType<typeof useStoryVideo>> = {}): string {
  const storyVideo = {
    cancel: () => {},
    download: () => {},
    fail: () => {},
    feedback: null,
    finish: () => {},
    mimeType: "video/mp4;codecs=avc1.640028",
    share: async () => {},
    start: () => {},
    state,
    ...values,
  };

  return renderToStaticMarkup(createElement(StoryVideoBox, { player: PLAYER, storyVideo }));
}

test("nothing is recorded before the player asks", () => {
  const html = renderBox({ status: "idle" });

  assert.match(html, /vídeo de 7 segundos.*Gravar vídeo.*não tem som/);
  assert.doesNotMatch(html, /\[recorder|disabled=""/);
});

test("a browser without MP4 gets an explanation and no button", () => {
  const html = renderBox({ status: "idle" }, { mimeType: null });

  assert.match(html, /não grava vídeo em MP4.*Poste a imagem/);
  assert.doesNotMatch(html, /<button/);
  // While it is not known, the player cannot start.
  assert.match(renderBox({ status: "idle" }, { mimeType: undefined }), /<button[^>]* disabled=""/);
});

test("the recording can be cancelled, and stops while the page is hidden", () => {
  assert.match(renderBox(RECORDING), /\[recorder 1080\].*Cancelar/);

  const html = renderBox(getNextVideoState(RECORDING, { type: "page-hidden" }));
  assert.match(html, /Cancelar.*role="status"[^>]*>Você saiu desta tela/);
  assert.doesNotMatch(html, /\[recorder/);
});

test("a video that is ready can be seen, shared, downloaded and recorded again", () => {
  const html = renderBox(
    { status: "ready", video: { url: "blob:video" } as StoryFile },
    { feedback: { text: "Vídeo baixado!", tone: "success" } },
  );

  assert.match(html, /<video[^>]* src="blob:video"/);
  assert.match(html, /Compartilhar no Instagram.*Baixar vídeo.*Gravar de novo.*Vídeo baixado!/);
});

test("a failure says what happened and lets the player try again", () => {
  assert.match(
    renderBox({ failure: "graphics", status: "failed" }),
    /role="alert".*parou de desenhar.*poste a imagem.*Tentar novamente/,
  );
});
