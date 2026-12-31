import assert from "node:assert/strict";
import { test } from "node:test";

import type { StoryFile } from "./story-file.ts";
import { createStoryVideoStore } from "./story-video-store.ts";

const createVideo = (url: string) => ({ url }) as StoryFile;

function createStore() {
  const revokedUrls: string[] = [];

  return { revokedUrls, store: createStoryVideoStore((url) => revokedUrls.push(url)) };
}

test("the address of a video lives until another recording starts, or until the player leaves", () => {
  const { revokedUrls, store } = createStore();
  let changeCount = 0;
  const unsubscribe = store.subscribe(() => {
    changeCount += 1;
  });
  store.dispatch({ quality: "high", type: "start" });
  const firstVideo = createVideo("blob:first");
  store.dispatch({ type: "finished", video: firstVideo });
  store.dispatch({ type: "cancel" });
  assert.equal(store.getState().status, "ready");
  assert.ok(store.hasVideo(firstVideo));
  assert.deepEqual(revokedUrls, []);
  assert.equal(changeCount, 3);

  store.dispatch({ quality: "high", type: "start" });
  assert.deepEqual(revokedUrls, ["blob:first"]);
  assert.ok(!store.hasVideo(firstVideo));

  store.dispatch({ type: "finished", video: createVideo("blob:second") });
  unsubscribe();
  store.dispatch({ type: "left" });
  assert.deepEqual(revokedUrls, ["blob:first", "blob:second"]);
  assert.equal(changeCount, 5);
});

test("the address of a video that nobody can use is revoked at once", () => {
  const { revokedUrls, store } = createStore();
  // Never started, cancelled, and after the player left.
  store.dispatch({ type: "finished", video: createVideo("blob:early") });
  store.dispatch({ quality: "high", type: "start" });
  store.dispatch({ type: "cancel" });
  store.dispatch({ type: "finished", video: createVideo("blob:cancelled") });
  store.dispatch({ quality: "high", type: "start" });
  store.dispatch({ type: "left" });
  store.dispatch({ type: "finished", video: createVideo("blob:late") });

  assert.deepEqual(store.getState(), { status: "idle" });
  assert.deepEqual(revokedUrls, ["blob:early", "blob:cancelled", "blob:late"]);
});

test("the address of a video that does not play is revoked", () => {
  const { revokedUrls, store } = createStore();
  store.dispatch({ quality: "high", type: "start" });
  store.dispatch({ type: "finished", video: createVideo("blob:broken") });
  store.dispatch({ failure: "recorder", type: "failed" });

  assert.equal(store.getState().status, "failed");
  assert.deepEqual(revokedUrls, ["blob:broken"]);
});
