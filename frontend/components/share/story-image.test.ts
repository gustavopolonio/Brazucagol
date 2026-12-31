import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getCoverBox,
  getCrestSources,
  getFittingFontSize,
  getStoryTexts,
  STORY_HEIGHT,
  STORY_WIDTH,
} from "./story-image.ts";

const VALUES: Parameters<typeof getStoryTexts>[0] = {
  clubName: "Palmeiras",
  handle: "brazucagol",
  inviteLink: "https://app.test/?ref=23456789ABCD",
  level: { id: 39, name: "Special Dark" },
  name: "Canhotinha10",
  totalGoals: 1981,
};

test("the image has the player, the club, the invite and the official account", () => {
  assert.deepEqual(getStoryTexts(VALUES), {
    clubName: "Palmeiras",
    goals: "1.981 gols",
    handle: "@brazucagol",
    invite: "Jogue comigo: app.test/?ref=23456789ABCD",
    level: "Nível 39 · Special Dark",
    name: "Canhotinha10",
  });
});

test("a level without a name, one goal and a player without a club", () => {
  const texts = getStoryTexts({ ...VALUES, clubName: null, level: { id: 1, name: null }, totalGoals: 1 });

  assert.equal(texts.level, "Nível 1");
  assert.equal(texts.goals, "1 gol");
  assert.equal(texts.clubName, null);
});

test("a long text gets smaller until it fits, but not too small to read", () => {
  assert.equal(getFittingFontSize(90, 500, 900), 90);
  assert.equal(getFittingFontSize(90, 1800, 900), 45);
  assert.equal(getFittingFontSize(90, 90_000, 900), 24);
});

test("the background covers the whole Story, with its own proportion", () => {
  for (const [imageWidth, imageHeight] of [[1254, 1254], [3000, 1000], [500, 2000]]) {
    const { height, left, top, width } = getCoverBox(imageWidth, imageHeight);

    assert.ok(left <= 0 && top <= 0 && left + width >= STORY_WIDTH && top + height >= STORY_HEIGHT);
    assert.ok(Math.abs(width / height - imageWidth / imageHeight) < 0.001);
  }
});

test("the crest comes first from an address of the app, which never blocks the file of the image", () => {
  assert.deepEqual(getCrestSources("https://crests.test/a.png?x=1&y=2"), [
    "/_next/image?url=https%3A%2F%2Fcrests.test%2Fa.png%3Fx%3D1%26y%3D2&w=256&q=75",
    "https://crests.test/a.png?x=1&y=2",
  ]);
});
