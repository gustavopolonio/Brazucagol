import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { formatCooldown, getRemainingSeconds, startCountdown } from "./cooldown-countdown.ts";

beforeEach(() => mock.timers.enable({ apis: ["Date", "setTimeout"] }));
afterEach(() => mock.timers.reset());

test("the remaining seconds are 0 only when the cooldown is over", () => {
  const deadline = Date.now() + 2_500;

  assert.equal(getRemainingSeconds(deadline), 3);
  mock.timers.tick(2_499);
  assert.equal(getRemainingSeconds(deadline), 1);
  mock.timers.tick(1);
  assert.equal(getRemainingSeconds(deadline), 0);
  mock.timers.tick(60_000);
  assert.equal(getRemainingSeconds(deadline), 0);
});

test("ticks exactly when the shown second changes, and stops at 0", () => {
  const startTimestamp = Date.now();
  const deadline = startTimestamp + 2_500;
  const ticks: number[][] = [];
  startCountdown(deadline, () => ticks.push([Date.now() - startTimestamp, getRemainingSeconds(deadline)]));

  for (let elapsedMilliseconds = 0; elapsedMilliseconds < 10_000; elapsedMilliseconds += 1) {
    mock.timers.tick(1);
  }

  assert.deepEqual(ticks, [[500, 2], [1_500, 1], [2_500, 0]]);
});

test("follows the clock when the timers were late", () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: 0 });
  const deadline = 600_000;

  // A computer that slept for 9 minutes: only the clock moved.
  mock.timers.setTime(540_000);

  assert.equal(getRemainingSeconds(deadline), 60);
});

test("a stopped countdown does not tick", () => {
  let tickCount = 0;
  const stopCountdown = startCountdown(Date.now() + 5_000, () => (tickCount += 1));

  mock.timers.tick(1_000);
  stopCountdown();
  mock.timers.tick(10_000);

  assert.equal(tickCount, 1);
});

test("formats minutes, and hours when there are any", () => {
  assert.equal(formatCooldown(9), "0:09");
  assert.equal(formatCooldown(600), "10:00");
  assert.equal(formatCooldown(3_725), "1:02:05");
});
