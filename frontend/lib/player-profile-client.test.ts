import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { INITIAL_GAMEPLAY_STATE, useGameplayStore } from "../stores/gameplayStore.ts";
import { INITIAL_PLAYER_PROFILE_STATE, usePlayerProfileStore } from "../stores/playerProfileStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import type { PlayerProfile } from "./player-profile-api.ts";
import { createPlayerProfileClient, type PlayerProfileClient } from "./player-profile-client.ts";
import type { GoalResult } from "./socket-events.ts";

const NOW = Date.UTC(2026, 0, 1);
const ONE_HOUR_MILLISECONDS = 60 * 60_000;
const PROFILE: PlayerProfile = {
  club: null,
  id: "player-id",
  isVipActive: false,
  level: { iconUrl: null, id: 2, name: "Sub-8", nextLevelRequiredTotalGoals: 280 },
  name: "Canhotinha10",
  seasonGoals: 5,
  totalGoals: 60,
  vipExpiresAt: null,
};

let startedClient: PlayerProfileClient | null = null;

async function letRequestsFinish() {
  for (let turn = 0; turn < 10; turn += 1) {
    await Promise.resolve();
  }
}

async function advance(milliseconds: number) {
  mock.timers.tick(milliseconds);
  await letRequestsFinish();
}

/** The test plays the server: it changes `server` and sends the results. */
function createTestClient() {
  const server = { answer: async (): Promise<PlayerProfile> => PROFILE };
  const counts = { requests: 0, sessionRefusals: 0 };
  const listeners = new Set<(result: GoalResult) => void>();
  const client = createPlayerProfileClient({
    api: {
      getPlayerProfile: () => {
        counts.requests += 1;
        return server.answer();
      },
    },
    socketClient: {
      on: (_eventName, listener) => {
        listeners.add(listener as (result: GoalResult) => void);
        return () => listeners.delete(listener as (result: GoalResult) => void);
      },
    },
  });
  startedClient = client;

  return {
    client,
    counts,
    sendResult: async (result: GoalResult) => {
      listeners.forEach((listener) => listener(result));
      await letRequestsFinish();
    },
    server,
    start: async () => {
      client.start({ onSessionRefused: () => (counts.sessionRefusals += 1) });
      await letRequestsFinish();
    },
  };
}

function createGoalResult(status: "missed" | "scored"): GoalResult {
  return {
    actionType: "auto",
    awayGoals: 0,
    effectiveTotalGoals: 61,
    homeGoals: 1,
    matchId: "match-1",
    playerId: "player-1",
    playerLevel: 2,
    status,
  };
}

function failWith(status: number) {
  return async () => {
    throw new ApiError({ serverMessage: null, status });
  };
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: NOW });
  useGameplayStore.setState(INITIAL_GAMEPLAY_STATE);
  useSocketConnectionStore.getState().setConnection("disconnected");
});

afterEach(() => {
  startedClient?.stop();
  mock.timers.reset();
});

test("loads the profile once, also without the socket, and gives the level and the goals to the gameplay store", async () => {
  const { client, counts, start } = createTestClient();
  client.refresh();
  assert.equal(counts.requests, 0);

  await start();
  assert.deepEqual(usePlayerProfileStore.getState(), { failure: null, profile: PROFILE });
  const { playerLevel, totalGoals } = useGameplayStore.getState();
  assert.deepEqual({ playerLevel, totalGoals }, { playerLevel: 2, totalGoals: 60 });

  useSocketConnectionStore.getState().setConnection("connecting");
  useSocketConnectionStore.getState().setConnection("connected");
  await advance(10 * ONE_HOUR_MILLISECONDS);
  assert.equal(counts.requests, 1);
});

test("loads it again after a goal and after the socket was disconnected", async () => {
  const { counts, sendResult, server, start } = createTestClient();
  const { setConnection } = useSocketConnectionStore.getState();
  setConnection("connected");
  await start();

  await sendResult(createGoalResult("missed"));
  assert.equal(counts.requests, 1);

  server.answer = async () => ({ ...PROFILE, seasonGoals: 6, totalGoals: 61 });
  await sendResult(createGoalResult("scored"));
  assert.equal(counts.requests, 2);
  assert.equal(usePlayerProfileStore.getState().profile?.seasonGoals, 6);

  setConnection("connecting", "connection_lost");
  await letRequestsFinish();
  assert.equal(counts.requests, 2);
  setConnection("connected");
  await letRequestsFinish();
  assert.equal(counts.requests, 3);
});

test("an answer from before the last goal is not used", async () => {
  const { sendResult, server, start } = createTestClient();
  let sendOldAnswer: (profile: PlayerProfile) => void = () => {};
  server.answer = () => new Promise((resolve) => (sendOldAnswer = resolve));
  await start();

  server.answer = async () => ({ ...PROFILE, totalGoals: 61 });
  await sendResult(createGoalResult("scored"));
  sendOldAnswer(PROFILE);
  await letRequestsFinish();

  assert.equal(usePlayerProfileStore.getState().profile?.totalGoals, 61);
  assert.equal(useGameplayStore.getState().totalGoals, 61);
});

test("asks again when the VIP ends, and not at once while the server says that it is active", async () => {
  const { counts, server, start } = createTestClient();
  const vipExpiresAt = new Date(NOW + ONE_HOUR_MILLISECONDS / 2);
  server.answer = async () => ({ ...PROFILE, isVipActive: true, vipExpiresAt });
  await start();

  await advance(ONE_HOUR_MILLISECONDS / 2 - 1);
  assert.equal(counts.requests, 1);
  await advance(1);
  assert.equal(counts.requests, 2);

  server.answer = async () => ({ ...PROFILE, vipExpiresAt });
  await advance(29_999);
  assert.equal(counts.requests, 2);
  await advance(1);
  assert.equal(counts.requests, 3);
  assert.equal(usePlayerProfileStore.getState().profile?.isVipActive, false);

  await advance(10 * ONE_HOUR_MILLISECONDS);
  assert.equal(counts.requests, 3);
});

test("a long VIP does not overflow the timer", async () => {
  const { counts, server, start } = createTestClient();
  const vipExpiresAt = new Date(NOW + 60 * 24 * ONE_HOUR_MILLISECONDS);
  server.answer = async () => ({ ...PROFILE, isVipActive: true, vipExpiresAt });
  await start();
  await advance(ONE_HOUR_MILLISECONDS - 1);
  assert.equal(counts.requests, 1);
});

test("tries again after a failure, and keeps the last known profile", async () => {
  const { counts, sendResult, server, start } = createTestClient();
  server.answer = failWith(NO_RESPONSE_STATUS);
  await start();
  assert.equal(usePlayerProfileStore.getState().profile, null);
  assert.match(usePlayerProfileStore.getState().failure?.message ?? "", /falar com o servidor/);

  server.answer = async () => PROFILE;
  await advance(1_000);
  assert.deepEqual(usePlayerProfileStore.getState(), { failure: null, profile: PROFILE });
  assert.equal(counts.requests, 2);

  server.answer = failWith(500);
  await sendResult(createGoalResult("scored"));
  assert.equal(usePlayerProfileStore.getState().profile, PROFILE);
  assert.match(usePlayerProfileStore.getState().failure?.message ?? "", /carregar o seu jogador/);
});

test("the player can ask for it after a failure", async () => {
  const { client, server, start } = createTestClient();
  server.answer = async () => {
    throw new Error("The API answered with a profile that cannot be read");
  };
  await start();
  assert.notEqual(usePlayerProfileStore.getState().failure, null);

  server.answer = async () => PROFILE;
  client.reload();
  assert.deepEqual(usePlayerProfileStore.getState(), INITIAL_PLAYER_PROFILE_STATE);
  await letRequestsFinish();
  assert.equal(usePlayerProfileStore.getState().profile, PROFILE);
});

for (const status of [401, 403]) {
  test(`a session refused with ${status} is reported once and the request is not repeated`, async () => {
    const { client, counts, server, start } = createTestClient();
    server.answer = failWith(status);
    await start();
    await advance(ONE_HOUR_MILLISECONDS);
    assert.deepEqual(counts, { requests: 1, sessionRefusals: 1 });

    client.reload();
    await letRequestsFinish();
    assert.deepEqual(counts, { requests: 2, sessionRefusals: 2 });
  });
}

test("stop forgets the player and ignores the answer that was on its way", async () => {
  const { client, counts, server, start } = createTestClient();
  let sendAnswer: (profile: PlayerProfile) => void = () => {};
  await start();
  server.answer = () => new Promise((resolve) => (sendAnswer = resolve));
  client.refresh();
  client.stop();
  sendAnswer(PROFILE);
  await letRequestsFinish();

  assert.deepEqual(usePlayerProfileStore.getState(), INITIAL_PLAYER_PROFILE_STATE);
  client.refresh();
  assert.equal(counts.requests, 2);
});
