import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { getNextExpiration, startExpiryTimer } from "./expiry-timer.ts";
import type { ItemLot } from "./item-lots.ts";

const DAY_MILLISECONDS = 24 * 60 * 60_000;

beforeEach(() => mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date("2026-12-30T12:00:00.000Z") }));
afterEach(() => mock.timers.reset());

function startTestTimer(millisecondsLeft: number | null) {
  const onExpired = mock.fn();
  const onTick = mock.fn();
  const stop = startExpiryTimer({
    nextExpiration: millisecondsLeft === null ? null : Date.now() + millisecondsLeft,
    onExpired,
    onTick,
  });

  return { onExpired, onTick, stop };
}

test("finds the first date among the lots of all the items", () => {
  const createLot = (expiresAt: string | null): ItemLot => ({ expiresAt, expiryType: "end_of_next_season", quantity: 1 });

  assert.equal(getNextExpiration([]), null);
  assert.equal(getNextExpiration([{ lots: [createLot(null)] }]), null);
  assert.equal(
    getNextExpiration([
      { lots: [createLot("2027-01-03T12:00:00.000Z"), createLot(null)] },
      { lots: [createLot("2027-01-02T12:00:00.000Z")] },
    ]),
    Date.parse("2027-01-02T12:00:00.000Z"),
  );
});

test("tells about the expiry at its moment, and never before", () => {
  const { onExpired } = startTestTimer(90_000);

  mock.timers.tick(60_000);
  mock.timers.tick(29_999);
  assert.equal(onExpired.mock.callCount(), 0);
  mock.timers.tick(1);
  assert.equal(onExpired.mock.callCount(), 1);
});

test("a date that is further than the longest delay of a timer does not expire at once", () => {
  const { onExpired, onTick } = startTestTimer(40 * DAY_MILLISECONDS);

  mock.timers.tick(60_000);
  assert.equal(onExpired.mock.callCount(), 0);
  assert.equal(onTick.mock.callCount(), 1);
  assert.deepEqual(onTick.mock.calls[0].arguments, [new Date("2026-12-30T12:01:00.000Z")]);
});

test("asks again while the server does not agree, soon at first and then once a minute", () => {
  const late = startTestTimer(-1);
  mock.timers.tick(4_999);
  assert.equal(late.onExpired.mock.callCount(), 0);
  mock.timers.tick(1);
  mock.timers.tick(5_000);
  assert.equal(late.onExpired.mock.callCount(), 2);
  late.stop();

  // The clock of this device is a day ahead.
  const wrongClock = startTestTimer(-DAY_MILLISECONDS);
  mock.timers.tick(59_999);
  assert.equal(wrongClock.onExpired.mock.callCount(), 0);
  mock.timers.tick(1);
  assert.equal(wrongClock.onExpired.mock.callCount(), 1);
});

test("does nothing after it is stopped, nor tells about an expiry when nothing expires", () => {
  const stopped = startTestTimer(1_000);
  stopped.stop();
  const withoutExpiry = startTestTimer(null);
  mock.timers.tick(60_000);

  assert.equal(stopped.onExpired.mock.callCount() + stopped.onTick.mock.callCount(), 0);
  assert.equal(withoutExpiry.onExpired.mock.callCount(), 0);
  assert.equal(withoutExpiry.onTick.mock.callCount(), 1);
});

test("can be stopped by what it calls", () => {
  const onExpired = mock.fn(() => stop());
  const stop = startExpiryTimer({ nextExpiration: Date.now() + 1_000, onExpired, onTick: () => {} });

  mock.timers.tick(1_000);
  mock.timers.tick(60_000);
  assert.equal(onExpired.mock.callCount(), 1);
});
