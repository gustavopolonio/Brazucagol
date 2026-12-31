import assert from "node:assert/strict";
import { test } from "node:test";

import type { StoryFile } from "./story-file.ts";
import {
  FULL_VIDEO_SIZE,
  getNextVideoState,
  getStoryVideoFailureText,
  getStoryVideoFileType,
  getStoryVideoMimeType,
  getVideoProgress,
  isPictureDue,
  isRecordingTooSlow,
  JUGGLE_LOOP_SECONDS,
  SMALL_VIDEO_SIZE,
  VIDEO_SECONDS,
  type StoryVideoEvent,
  type StoryVideoState,
} from "./story-video.ts";

const VIDEO = { url: "blob:video" } as StoryFile;

function getState(...events: StoryVideoEvent[]): StoryVideoState {
  return events.reduce(getNextVideoState, { status: "idle" } as StoryVideoState);
}

function getRecording(...events: StoryVideoEvent[]) {
  const state = getState(...events);
  assert.ok(state.status === "recording");

  return state;
}

test("records only MP4 with H.264, which Instagram accepts", () => {
  assert.equal(getStoryVideoMimeType(() => true), "video/mp4;codecs=avc1.640028");
  assert.equal(
    getStoryVideoMimeType((mimeType) => mimeType === "video/mp4;codecs=avc1.42E028"),
    "video/mp4;codecs=avc1.42E028",
  );

  // Firefox, an old Chrome, and a browser that saves MP4 only with another codec.
  assert.equal(getStoryVideoMimeType((mimeType) => mimeType.startsWith("video/webm")), null);
  assert.equal(getStoryVideoMimeType((mimeType) => ["video/mp4", "video/mp4;codecs=vp09.00.10.08"].includes(mimeType)), null);
  // Level 3.0 is too low for the size of the video.
  assert.equal(getStoryVideoMimeType((mimeType) => mimeType === "video/mp4;codecs=avc1.42E01E"), null);
  assert.equal(getStoryVideoMimeType(null), null);
});

test("the file has the type without the codecs, and another format is not a file to share", () => {
  assert.equal(getStoryVideoFileType("video/mp4;codecs=avc1.640028"), "video/mp4");
  assert.equal(getStoryVideoFileType("video/mp4"), "video/mp4");
  assert.equal(getStoryVideoFileType("video/webm;codecs=vp9"), null);
});

test("both sizes have the proportion of a Story, and the video has whole loops of about 7 seconds", () => {
  for (const { height, width } of [FULL_VIDEO_SIZE, SMALL_VIDEO_SIZE]) {
    assert.equal(width / height, 9 / 16);
    // H.264 needs even numbers.
    assert.equal((width % 2) + (height % 2), 0);
  }

  assert.equal(VIDEO_SECONDS % JUGGLE_LOOP_SECONDS, 0);
  assert.equal(Math.round(VIDEO_SECONDS), 7);
});

test("takes 30 pictures per second from a screen of 60, also when the refreshes are not exactly on time", () => {
  assert.equal(isPictureDue(16.7), false);
  assert.equal(isPictureDue(32.9), true);
  assert.equal(isPictureDue(Infinity), true);
});

test("a recording is too slow only after some time with few pictures", () => {
  assert.equal(isRecordingTooSlow(3, 1, FULL_VIDEO_SIZE), false);
  assert.equal(isRecordingTooSlow(30, 2, FULL_VIDEO_SIZE), true);
  assert.equal(isRecordingTooSlow(60, 2, FULL_VIDEO_SIZE), false);
  // The smaller size is the last chance, so it accepts less.
  assert.equal(isRecordingTooSlow(30, 2, SMALL_VIDEO_SIZE), false);
  assert.equal(isRecordingTooSlow(20, 2, SMALL_VIDEO_SIZE), true);
});

test("the progress goes from 0 to 100", () => {
  assert.equal(getVideoProgress(0), 0);
  assert.equal(getVideoProgress(VIDEO_SECONDS / 2), 50);
  assert.equal(getVideoProgress(VIDEO_SECONDS + 1), 100);
});

test("a weak device records in the smaller size from the start", () => {
  assert.equal(getRecording({ quality: "high", type: "start" }).attempt.size, FULL_VIDEO_SIZE);

  const { attempt } = getRecording({ quality: "low", type: "start" });
  assert.equal(attempt.size, SMALL_VIDEO_SIZE);
  assert.equal(attempt.quality, "low");
});

test("a recording that is slow or refused starts again in the smaller size, and then fails", () => {
  for (const failure of ["slow", "recorder"] as const) {
    const state = getRecording({ quality: "high", type: "start" }, { failure, type: "failed" });
    assert.equal(state.attempt.id, 2);
    assert.equal(state.attempt.size, SMALL_VIDEO_SIZE);
    assert.match(state.notice ?? "", /recomeçou em um tamanho menor/);

    assert.deepEqual(getNextVideoState(state, { failure, type: "failed" }), { failure, status: "failed" });
  }

  assert.deepEqual(getState({ quality: "high", type: "start" }, { failure: "graphics", type: "failed" }), {
    failure: "graphics",
    status: "failed",
  });
});

test("leaving the page stops the recording, and coming back starts another one", () => {
  const hiddenState = getRecording({ quality: "high", type: "start" }, { type: "page-hidden" });
  assert.equal(hiddenState.isPageHidden, true);
  // The browser may take the GPU of a page that nobody sees. It starts again anyway.
  assert.equal(getNextVideoState(hiddenState, { failure: "graphics", type: "failed" }), hiddenState);

  const shownState = getNextVideoState(hiddenState, { type: "page-shown" });
  assert.ok(shownState.status === "recording" && !shownState.isPageHidden);
  assert.equal(shownState.attempt.id, 2);
  assert.equal(shownState.attempt.size, FULL_VIDEO_SIZE);
  assert.match(shownState.notice ?? "", /Você saiu desta tela/);
});

test("cancelling only stops a recording, and a video that the browser cannot play is not kept", () => {
  assert.deepEqual(getState({ quality: "high", type: "start" }, { type: "cancel" }), { status: "idle" });

  const readyState = getState({ quality: "high", type: "start" }, { type: "finished", video: VIDEO });
  assert.deepEqual(readyState, { status: "ready", video: VIDEO });
  assert.equal(getNextVideoState(readyState, { type: "cancel" }), readyState);
  assert.deepEqual(getNextVideoState(readyState, { failure: "recorder", type: "failed" }), {
    failure: "recorder",
    status: "failed",
  });
});

test("every failure says that the image is still there", () => {
  for (const failure of ["avatar", "graphics", "recorder", "slow", "story", "timeout"] as const) {
    assert.match(getStoryVideoFailureText(failure), /\. Se preferir, poste a imagem\.$/);
  }
});
