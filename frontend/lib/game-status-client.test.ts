import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { toRoundClockView } from "../components/layout/round-clock-view.ts";
import { INITIAL_GAME_STATUS_STATE, useGameStatusStore } from "../stores/gameStatusStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { ApiError } from "./api-client.ts";
import { getRemainingSeconds } from "./cooldown-countdown.ts";
import type { GameStatus } from "./game-status-api.ts";
import { createGameStatusClient, type GameStatusClient } from "./game-status-client.ts";

const DAY_MILLISECONDS = 24 * 60 * 60_000;
const ROUND_END = Date.parse("2026-12-31T22:00:00.000Z");
/** 90 seconds before the end of the round. */
const SERVER_START = ROUND_END - 90_000;
const SEASON = { id: "season-id", name: "2026/2027" };

function createRound(number: number, startTimestamp: number, status: "in_progress" | "pending") {
  return {
    endsAt: new Date(startTimestamp + DAY_MILLISECONDS).toISOString(),
    number,
    startsAt: new Date(startTimestamp).toISOString(),
    status,
  };
}

const FIRST_ROUND = createRound(1, ROUND_END - DAY_MILLISECONDS, "in_progress");
const SECOND_ROUND = createRound(2, ROUND_END, "in_progress");

let fakeDocument: EventTarget & { visibilityState: string };
let startedClient: GameStatusClient | null = null;

async function letRequestsFinish() {
  for (let turn = 0; turn < 10; turn += 1) {
    await Promise.resolve();
  }
}

async function advance(milliseconds: number) {
  mock.timers.tick(milliseconds);
  await letRequestsFinish();
}

/** The clock of the device can be wrong: the one of the server only follows how much time passed. */
async function startTestClient({ deviceClockError = 0, round = FIRST_ROUND as GameStatus["round"] } = {}) {
  mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: SERVER_START + deviceClockError });
  const server = { failureStatus: null as number | null, round };
  const counts = { requests: 0, sessionRefusals: 0 };
  const client = createGameStatusClient({
    api: {
      getGameStatus: async () => {
        counts.requests += 1;

        if (server.failureStatus !== null) {
          throw new ApiError({ serverMessage: null, status: server.failureStatus });
        }

        const serverTime = new Date(Date.now() - deviceClockError).toISOString();
        return { round: server.round, season: SEASON, serverTime };
      },
    },
  });
  startedClient = client;
  client.start({ onSessionRefused: () => (counts.sessionRefusals += 1) });
  await letRequestsFinish();

  return { client, counts, server };
}

function getScreenTexts() {
  const { roundDeadline, ...state } = useGameStatusStore.getState();
  const view = toRoundClockView(state, roundDeadline === null ? 0 : getRemainingSeconds(roundDeadline));

  return view && [view.seasonText, view.clockText, view.roundText];
}

beforeEach(() => {
  fakeDocument = Object.assign(new EventTarget(), { visibilityState: "visible" });
  Object.assign(globalThis, { document: fakeDocument });
  useSocketConnectionStore.getState().setConnection("disconnected");
});

afterEach(() => {
  startedClient?.stop();
  mock.timers.reset();
  Reflect.deleteProperty(globalThis, "document");
});

for (const deviceClockError of [0, -3 * DAY_MILLISECONDS, 3 * DAY_MILLISECONDS]) {
  test(`counts and changes the round with the clock of the device ${deviceClockError} ms wrong`, async () => {
    const { server } = await startTestClient({ deviceClockError });
    assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "00:01:30", "1ª rodada"]);

    await advance(60_000);
    await advance(29_000);
    assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "00:00:01", "1ª rodada"]);

    await advance(1_000);
    assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "00:00:00", "1ª rodada encerrando"]);

    // The workers take a moment to change the round
    await advance(1_000);
    assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "00:00:00", "1ª rodada encerrando"]);
    server.round = SECOND_ROUND;
    await advance(10_000);
    assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "23:59:49", "2ª rodada"]);
  });
}

test("a round that did not start counts to its start, also some months later", async () => {
  await startTestClient({ round: createRound(1, SERVER_START + 100 * DAY_MILLISECONDS, "pending") });
  assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "2400:00:00", "Próxima: 1ª rodada"]);
});

test("asks once a minute while the tab is visible, and when it is visible or connected again", async () => {
  const { counts } = await startTestClient({ round: null });
  assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "--:--:--", "Sem rodada"]);
  await advance(60_000);
  assert.equal(counts.requests, 2);

  fakeDocument.visibilityState = "hidden";
  await advance(600_000);
  assert.equal(counts.requests, 2);
  fakeDocument.visibilityState = "visible";
  fakeDocument.dispatchEvent(new Event("visibilitychange"));
  await letRequestsFinish();
  assert.equal(counts.requests, 3);

  useSocketConnectionStore.getState().setConnection("connected");
  await letRequestsFinish();
  assert.equal(counts.requests, 4);
});

test("a clock that was changed while the screen is open is right again in a minute", async () => {
  const round = createRound(1, SERVER_START - 60_000, "in_progress");
  const { server } = await startTestClient({ round });
  const { roundDeadline } = useGameStatusStore.getState();
  useGameStatusStore.setState({ roundDeadline: Number(roundDeadline) + DAY_MILLISECONDS });
  server.round = round;
  await advance(60_000);
  assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "23:58:00", "1ª rodada"]);
});

test("a failure keeps the round until its time is over, and then offers to try again", async () => {
  const { client, server } = await startTestClient();
  server.failureStatus = 500;
  await advance(60_000);
  assert.notEqual(useGameStatusStore.getState().failure, null);
  assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "00:00:30", "1ª rodada"]);

  await advance(30_000);
  assert.equal(getScreenTexts(), null);

  server.failureStatus = null;
  server.round = SECOND_ROUND;
  client.reload();
  await letRequestsFinish();
  assert.deepEqual(getScreenTexts(), ["Temporada 2026/2027", "24:00:00", "2ª rodada"]);
});

test("tries again by itself after a failure", async () => {
  const { client, counts, server } = await startTestClient();
  client.stop();
  server.failureStatus = 500;
  client.start({ onSessionRefused: () => {} });
  await letRequestsFinish();
  assert.equal(getScreenTexts(), null);

  server.failureStatus = null;
  await advance(1_000);
  assert.equal(counts.requests, 3);
  assert.deepEqual(getScreenTexts()?.[2], "1ª rodada");
});

for (const status of [401, 403]) {
  test(`a session refused with ${status} is reported, and not asked again at once`, async () => {
    const { counts, server } = await startTestClient();
    server.failureStatus = status;
    await advance(60_000);
    assert.equal(counts.sessionRefusals, 1);
    await advance(59_000);
    assert.equal(counts.sessionRefusals, 1);
  });
}

test("stop forgets the round and asks nothing else", async () => {
  const { client, counts } = await startTestClient();
  client.stop();
  assert.deepEqual(useGameStatusStore.getState(), INITIAL_GAME_STATUS_STATE);
  client.reload();
  await advance(DAY_MILLISECONDS);
  assert.equal(counts.requests, 1);
});
