import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getLotExpiryText, type ItemLot } from "./item-lots.ts";
import { hasExpiringLot, keepLastItems, startItemsRefresh } from "./items-refresh.ts";

const DAY_MILLISECONDS = 24 * 60 * 60_000;
const SERVER_START = Date.parse("2026-12-30T12:00:00.000Z");
const { signal } = new AbortController();

class FakeDocument extends EventTarget {
  visibilityState = "visible";

  setVisibilityState(visibilityState: string) {
    this.visibilityState = visibilityState;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

let fakeDocument: FakeDocument;

beforeEach(() => {
  fakeDocument = new FakeDocument();
  Object.assign(globalThis, { document: fakeDocument });
});
afterEach(() => {
  mock.timers.reset();
  Reflect.deleteProperty(globalThis, "document");
});

/** A screen with one lot that expires 90 seconds after the start, in the clock of the server. */
function openScreen(deviceClockError: number) {
  const deviceStart = SERVER_START + deviceClockError;
  mock.timers.enable({ apis: ["Date", "setInterval"], now: deviceStart });

  const lot: ItemLot = { expiresAt: new Date(SERVER_START + 90_000).toISOString(), expiryType: "fixed_date", quantity: 1 };
  const screen = { expiredLots: [] as ItemLot[], requestsCount: 0, usableLots: [lot] };
  const stop = startItemsRefresh(() => {
    const isExpired = Date.now() - deviceStart >= 90_000;
    screen.requestsCount += 1;
    screen.usableLots = isExpired ? [] : [lot];
    screen.expiredLots = isExpired ? [lot] : [];
  });
  const getTexts = () => [
    ...screen.usableLots.map((usableLot) => getLotExpiryText(usableLot, { currentDate: new Date() })),
    ...screen.expiredLots.map((expiredLot) => getLotExpiryText(expiredLot, { currentDate: new Date(), isExpired: true })),
  ];

  return { getTexts, screen, stop };
}

test("an expired lot leaves the usable ones within a minute, whatever the clock of the device says", () => {
  for (const deviceClockError of [0, -DAY_MILLISECONDS, -60_000, DAY_MILLISECONDS]) {
    const { getTexts, screen, stop } = openScreen(deviceClockError);

    mock.timers.tick(60_000);
    assert.equal(screen.usableLots.length, 1);
    mock.timers.tick(60_000);
    assert.equal(screen.usableLots.length, 0);
    assert.deepEqual(getTexts(), ["venceu em 30/12/2026"]);

    stop();
    mock.timers.reset();
  }
});

test("a clock that is ahead asks the server as often as a right one, and never says that a usable lot expired", () => {
  const { getTexts, screen, stop } = openScreen(DAY_MILLISECONDS);

  for (let second = 1; second < 90; second += 1) {
    mock.timers.tick(1_000);
    assert.doesNotMatch(getTexts()[0], /venceu|vence /);
  }

  assert.equal(screen.requestsCount, 1);
  mock.timers.tick(211_000);
  assert.equal(screen.requestsCount, 5);
  stop();
});

test("waits while the tab is hidden, asks when it is visible again, and does nothing after it is stopped", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const onRefresh = mock.fn();
  const stop = startItemsRefresh(onRefresh);

  fakeDocument.setVisibilityState("hidden");
  mock.timers.tick(600_000);
  assert.equal(onRefresh.mock.callCount(), 0);
  fakeDocument.setVisibilityState("visible");
  assert.equal(onRefresh.mock.callCount(), 1);
  mock.timers.tick(60_000);
  assert.equal(onRefresh.mock.callCount(), 2);

  stop();
  fakeDocument.setVisibilityState("visible");
  mock.timers.tick(600_000);
  assert.equal(onRefresh.mock.callCount(), 2);
});

test("only items with an expiry have to be loaded again", () => {
  const neverLot: ItemLot = { expiresAt: null, expiryType: "never", quantity: 1 };

  assert.equal(hasExpiringLot([]), false);
  assert.equal(hasExpiringLot([{ lots: [neverLot] }]), false);
  assert.equal(hasExpiringLot([{ lots: [neverLot] }, { lots: [neverLot, { ...neverLot, expiryType: "end_of_next_season" }] }]), true);
  assert.equal(
    hasExpiringLot([{ lots: [{ expiresAt: "2026-12-30T12:00:00.000Z", expiryType: "fixed_date", quantity: 1 }] }]),
    true,
  );
});

test("a failed refresh keeps the last items, and the next one that works replaces them", async () => {
  const answers: (Error | string[])[] = [
    ["VIP", "Passe"],
    new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS }),
    new ApiError({ serverMessage: null, status: 500 }),
    ["Passe"],
  ];
  const load = keepLastItems(async () => {
    const answer = answers.shift();

    if (!Array.isArray(answer)) {
      throw answer;
    }

    return answer;
  });

  assert.deepEqual(await load(signal), { data: ["VIP", "Passe"], isOutdated: false });
  assert.deepEqual(await load(signal), { data: ["VIP", "Passe"], isOutdated: true });
  assert.deepEqual(await load(signal), { data: ["VIP", "Passe"], isOutdated: true });
  assert.deepEqual(await load(signal), { data: ["Passe"], isOutdated: false });
});

test("a refresh without an answer is a failure too, and keeps the last items", async () => {
  const timeoutController = new AbortController();
  const createTimeout = mock.method(AbortSignal, "timeout", () => timeoutController.signal);
  let isServerStuck = false;
  const load = keepLastItems((requestSignal) =>
    isServerStuck
      ? new Promise<string[]>((_resolve, reject) => {
        requestSignal.addEventListener("abort", () => reject(requestSignal.reason));
      })
      : Promise.resolve(["VIP"]),
  );

  await load(signal);
  isServerStuck = true;
  const stuckLoad = load(signal);
  timeoutController.abort();
  assert.deepEqual(await stuckLoad, { data: ["VIP"], isOutdated: true });
  assert.ok(Number(createTimeout.mock.calls[0].arguments[0]) < 60_000);
  createTimeout.mock.restore();
});
