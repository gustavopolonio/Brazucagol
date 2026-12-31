import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { INITIAL_GAMEPLAY_STATE, useGameplayStore } from "../stores/gameplayStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { getActionBarMessage } from "./action-bar-messages.ts";
import { getActionAvailability } from "./action-availability.ts";
import { getRemainingSeconds } from "./cooldown-countdown.ts";
import type { CurrentMatch, PlayerCooldowns } from "./gameplay-api.ts";
import {
  ATTEMPT_GUARD_MILLISECONDS,
  createGameplayClient,
  FEEDBACK_MILLISECONDS,
  GOAL_RESULT_TIMEOUT_MILLISECONDS,
  type GameplayClient,
} from "./gameplay-client.ts";
import type { GoalActionType, GoalResult } from "./socket-events.ts";

const ONE_HOUR_MILLISECONDS = 60 * 60_000;
const startedClients: GameplayClient[] = [];

/** Never settles, like a server that does not answer. */
function neverAnswer<Value>(): Promise<Value> {
  return new Promise(() => {});
}

/** The test plays the server: it changes `server` and sends the results. */
function createTestClient() {
  const server = {
    coins: 100,
    cooldowns: {
      isAutoGoalActive: true,
      isVipActive: false,
      remainingMilliseconds: { free_kick: 0, penalty: 0, trail: 0 },
    } as PlayerCooldowns,
    isDown: false,
    isSilent: false,
    match: {
      id: "match-1",
      round: {
        endsAt: new Date(Date.now() + ONE_HOUR_MILLISECONDS / 2).toISOString(),
        startsAt: new Date(Date.now() - ONE_HOUR_MILLISECONDS).toISOString(),
      },
      status: "in_progress",
    } as CurrentMatch | null,
  };
  const requestCounts = { coins: 0, cooldowns: 0, match: 0 };
  const attempts: unknown[] = [];
  const listeners = new Set<(result: GoalResult) => void>();
  let reconnectCount = 0;

  async function answer<Value>(value: Value): Promise<Value> {
    if (server.isDown) {
      throw new Error("The server is down");
    }

    return server.isSilent ? neverAnswer<Value>() : value;
  }

  const { setConnection } = useSocketConnectionStore.getState();
  const client = createGameplayClient({
    api: {
      getCoins: () => {
        requestCounts.coins += 1;
        return answer(server.coins);
      },
      getCooldowns: () => {
        requestCounts.cooldowns += 1;
        return answer(server.cooldowns);
      },
      getCurrentMatch: () => {
        requestCounts.match += 1;
        return answer(server.match);
      },
    },
    socketClient: {
      connect: () => {
        reconnectCount += 1;
        setConnection("connecting");
      },
      disconnect: () => setConnection("disconnected"),
      emit: (eventName, ...payload) => {
        attempts.push([eventName, ...payload]);
        return true;
      },
      on: (_eventName, listener) => {
        listeners.add(listener as (result: GoalResult) => void);
        return () => listeners.delete(listener as (result: GoalResult) => void);
      },
    },
  });

  startedClients.push(client);

  return {
    attempts,
    client,
    getReconnectCount: () => reconnectCount,
    listeners,
    requestCounts,
    sendResult: async (result: GoalResult) => {
      listeners.forEach((listener) => listener(result));
      await letRequestsFinish();
    },
    server,
    setConnection,
  };
}

async function letRequestsFinish() {
  await new Promise((resolve) => setImmediate(resolve));
}

async function advance(milliseconds: number) {
  mock.timers.tick(milliseconds);
  await letRequestsFinish();
}

async function createPlayingClient() {
  const testClient = createTestClient();
  testClient.client.start();
  testClient.setConnection("connected");
  await letRequestsFinish();
  return testClient;
}

/** What the button of the action bar does with the store. */
function getButton(actionType: GoalActionType) {
  const gameplay = useGameplayStore.getState();
  const availability = getActionAvailability(actionType, gameplay, useSocketConnectionStore.getState().status);
  const remainingSeconds = actionType === "auto" ? 0 : getRemainingSeconds(gameplay.cooldownDeadlines?.[actionType] ?? 0);

  return {
    appearance: availability.appearance,
    isClickable: !availability.isBlocked && remainingSeconds === 0,
    remainingSeconds,
  };
}

function getMessage() {
  return getActionBarMessage(useGameplayStore.getState(), useSocketConnectionStore.getState())?.text ?? null;
}

function createGoalResult(status: "missed" | "scored", actionType: GoalActionType): GoalResult {
  return {
    actionType,
    awayGoals: 0,
    effectiveTotalGoals: 7,
    homeGoals: 1,
    matchId: "match-1",
    playerId: "player-1",
    playerLevel: 2,
    status,
  };
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: Date.UTC(2026, 0, 1) });
  useGameplayStore.setState(INITIAL_GAMEPLAY_STATE);
  useSocketConnectionStore.getState().setConnection("disconnected");
});

afterEach(() => {
  // They share the stores.
  startedClients.splice(0).forEach((client) => client.stop());
  mock.timers.reset();
});

test("asks nothing before the socket is connected", async () => {
  const { client, requestCounts, setConnection } = createTestClient();
  client.start();
  setConnection("connecting");
  await advance(60_000);
  assert.deepEqual(requestCounts, { coins: 0, cooldowns: 0, match: 0 });
  assert.equal(getMessage(), "Conectando...");

  setConnection("connected");
  assert.equal(getMessage(), "Carregando...");
  assert.equal(getButton("free_kick").isClickable, false);
  await letRequestsFinish();
  assert.deepEqual(requestCounts, { coins: 1, cooldowns: 1, match: 1 });
  assert.equal(useGameplayStore.getState().coins, 100);
  assert.equal(getMessage(), null);
});

test("each button is disabled exactly while its own cooldown runs", async () => {
  const testClient = createTestClient();
  testClient.server.cooldowns.remainingMilliseconds = { free_kick: 42_300, penalty: 0, trail: 100_000 };
  testClient.client.start();
  testClient.setConnection("connected");
  await letRequestsFinish();

  assert.deepEqual(getButton("penalty"), { appearance: "normal", isClickable: true, remainingSeconds: 0 });
  assert.deepEqual(getButton("free_kick"), { appearance: "normal", isClickable: false, remainingSeconds: 43 });

  await advance(42_299);
  assert.equal(getButton("free_kick").isClickable, false);
  await advance(1);
  assert.equal(getButton("free_kick").isClickable, true);
  assert.deepEqual(getButton("trail"), { appearance: "normal", isClickable: false, remainingSeconds: 58 });
});

test("a player that is not in play yet has no action, until the server says so", async () => {
  const testClient = createTestClient();
  testClient.server.cooldowns.isAutoGoalActive = false;
  testClient.client.start();
  testClient.setConnection("connected");
  await letRequestsFinish();

  for (const actionType of ["auto", "free_kick", "penalty", "trail"] as const) {
    assert.deepEqual(getButton(actionType), { appearance: "inactive", isClickable: false, remainingSeconds: 0 });
  }
  assert.equal(getMessage(), "Entrando em campo...");
  assert.deepEqual(await testClient.client.attemptGoal("free_kick"), { status: "not_sent" });

  testClient.server.cooldowns = {
    ...testClient.server.cooldowns,
    isAutoGoalActive: true,
    remainingMilliseconds: { free_kick: 600_000, penalty: 600_000, trail: 600_000 },
  };
  await advance(1_000);
  assert.deepEqual(getButton("auto"), { appearance: "normal", isClickable: false, remainingSeconds: 0 });
  assert.equal(getButton("free_kick").remainingSeconds, 600);

  await advance(120_000);
  assert.equal(testClient.requestCounts.cooldowns, 2);
  assert.deepEqual(testClient.attempts, []);
});

test("a goal shows the values of the server and its new cooldown", async () => {
  const { attempts, client, requestCounts, sendResult, server } = await createPlayingClient();
  const outcome = client.attemptGoal("free_kick");
  assert.deepEqual(attempts, [["attempt_goal", { actionType: "free_kick", matchId: "match-1" }]]);
  assert.equal(getButton("free_kick").appearance, "waiting");
  assert.equal(getMessage(), null);

  server.coins = 115;
  server.cooldowns = {
    isAutoGoalActive: true,
    isVipActive: true,
    remainingMilliseconds: { free_kick: 299_900, penalty: 0, trail: 0 },
  };
  await sendResult(createGoalResult("scored", "free_kick"));

  assert.equal((await outcome).status, "scored");
  assert.equal(getMessage(), "GOL de falta!");
  assert.equal(getButton("free_kick").remainingSeconds, 300);
  assert.equal(getButton("trail").isClickable, true);
  const { coins, isVipActive, playerLevel, totalGoals } = useGameplayStore.getState();
  assert.deepEqual({ coins, isVipActive, playerLevel, totalGoals }, {
    coins: 115,
    isVipActive: true,
    playerLevel: 2,
    totalGoals: 7,
  });
  assert.deepEqual(requestCounts, { coins: 2, cooldowns: 2, match: 1 });

  await advance(FEEDBACK_MILLISECONDS);
  assert.equal(getMessage(), null);
});

test("a used action stays disabled while its new cooldown cannot be loaded", async () => {
  const { client, sendResult, server } = await createPlayingClient();
  void client.attemptGoal("trail");
  server.isDown = true;
  await sendResult(createGoalResult("missed", "trail"));
  assert.equal(getMessage(), "Não foi gol desta vez.");

  await advance(ATTEMPT_GUARD_MILLISECONDS * 10);
  assert.deepEqual(getButton("trail"), { appearance: "waiting", isClickable: false, remainingSeconds: 0 });
  assert.equal(getButton("free_kick").isClickable, true);

  server.isDown = false;
  server.cooldowns.remainingMilliseconds = { free_kick: 0, penalty: 0, trail: 500_000 };
  await advance(30_000);
  assert.equal(getButton("trail").appearance, "normal");
  assert.equal(getButton("trail").isClickable, false);
});

test("the cooldown of the answer is applied at once", async () => {
  const { client, sendResult, server } = await createPlayingClient();
  void client.attemptGoal("free_kick");
  server.isDown = true;
  await sendResult({ status: "cooldown", ttlRemainingSeconds: 95 });

  assert.equal(getMessage(), "Aguarde 1:35 para tentar de novo.");
  assert.equal(getButton("free_kick").remainingSeconds, 95);
  assert.equal(getButton("trail").isClickable, true);
});

const NEUTRAL_RESULTS: [GoalResult, string][] = [
  [{ status: "cooldown_unavailable" }, "Jogada indisponível agora. Tente novamente em instantes."],
  [{ status: "error" }, "Não foi possível fazer a jogada agora. Tente novamente."],
  [{ status: "match_not_in_progress" }, "Nenhuma partida em andamento agora."],
];

for (const [result, text] of NEUTRAL_RESULTS) {
  test(`"${result.status}" shows a neutral message and gives the button back`, async () => {
    const { client, requestCounts, sendResult } = await createPlayingClient();
    void client.attemptGoal("trail");
    await sendResult(result);

    assert.equal(getMessage(), text);
    assert.equal(requestCounts.match, result.status === "match_not_in_progress" ? 2 : 1);
    assert.equal(getButton("trail").isClickable, false);
    await advance(ATTEMPT_GUARD_MILLISECONDS);
    assert.equal(getButton("trail").isClickable, true);
  });
}

test("an offline player connects again to go back into play", async () => {
  const { client, getReconnectCount, sendResult, server, setConnection } = await createPlayingClient();
  void client.attemptGoal("trail");
  await sendResult({ status: "offline" });

  assert.equal(getReconnectCount(), 1);
  assert.equal(getMessage(), "Conectando...");
  assert.equal(getButton("trail").isClickable, false);

  server.cooldowns.remainingMilliseconds = { free_kick: 600_000, penalty: 600_000, trail: 600_000 };
  setConnection("connected");
  await letRequestsFinish();
  assert.equal(getMessage(), "Você estava fora de campo. Voltando ao jogo...");
  assert.equal(getButton("trail").remainingSeconds, 600);
});

test("a double click sends one request, and so does a click in another action", async () => {
  const { attempts, client, sendResult } = await createPlayingClient();
  void client.attemptGoal("free_kick");

  assert.deepEqual(await client.attemptGoal("free_kick"), { status: "not_sent" });
  assert.deepEqual(await client.attemptGoal("trail"), { status: "not_sent" });
  await sendResult({ status: "error" });
  assert.deepEqual(await client.attemptGoal("free_kick"), { status: "not_sent" });

  assert.equal(attempts.length, 1);
});

test("without an answer in 8 s the button comes back, even when the API does not answer either", async () => {
  const { client, requestCounts, server } = await createPlayingClient();
  const outcome = client.attemptGoal("free_kick");
  server.isSilent = true;

  await advance(GOAL_RESULT_TIMEOUT_MILLISECONDS - 1);
  assert.equal(getMessage(), null);
  await advance(1);
  assert.deepEqual(await outcome, { status: "timeout" });
  assert.equal(getMessage(), "O servidor demorou para responder. A jogada pode ter sido contada.");
  assert.equal(requestCounts.cooldowns, 2);
  assert.equal(getButton("free_kick").isClickable, false);

  await advance(ATTEMPT_GUARD_MILLISECONDS);
  assert.equal(getButton("free_kick").isClickable, true);
});

test("the 8 s are measured by the clock, not by the timers", async () => {
  const { client } = await createPlayingClient();
  const outcome = client.attemptGoal("free_kick");

  // The computer slept: the clock moved and the timers did not. `setTime` runs no timer.
  mock.timers.setTime(Date.now() + GOAL_RESULT_TIMEOUT_MILLISECONDS);
  await advance(250);

  assert.deepEqual(await outcome, { status: "timeout" });
});

test("a result after the timeout replaces the neutral message", async () => {
  const { client, sendResult, server } = await createPlayingClient();
  void client.attemptGoal("free_kick");
  await advance(GOAL_RESULT_TIMEOUT_MILLISECONDS);

  server.cooldowns.remainingMilliseconds = { free_kick: 590_000, penalty: 0, trail: 0 };
  await sendResult(createGoalResult("scored", "free_kick"));

  assert.equal(getMessage(), "GOL de falta!");
  assert.equal(getButton("free_kick").remainingSeconds, 590);
});

test("results of other tabs and auto goals update the values without a message", async () => {
  const { client, requestCounts, sendResult } = await createPlayingClient();
  await sendResult(createGoalResult("scored", "auto"));
  assert.equal(useGameplayStore.getState().totalGoals, 7);
  assert.equal(requestCounts.cooldowns, 1);

  // Neither ends the attempt of this tab.
  const outcome = client.attemptGoal("free_kick");
  await sendResult(createGoalResult("scored", "auto"));
  await sendResult(createGoalResult("scored", "trail"));
  assert.equal(getMessage(), null);
  assert.equal(getButton("free_kick").appearance, "waiting");
  assert.equal(requestCounts.cooldowns, 2);

  await sendResult(createGoalResult("missed", "free_kick"));
  assert.equal((await outcome).status, "missed");
});

test("an outcome that the caller shows, like the one of the penalty scene, has no message in the bar", async () => {
  const { attempts, client, sendResult } = await createPlayingClient();
  const outcome = client.attemptGoal("penalty", { isShownByCaller: true });
  await sendResult(createGoalResult("scored", "penalty"));

  assert.deepEqual(attempts, [["attempt_goal", { actionType: "penalty", matchId: "match-1" }]]);
  assert.equal((await outcome).status, "scored");
  assert.equal(getMessage(), null);
});

test("a result after the timeout has a message even when the caller shows the outcomes", async () => {
  const { client, sendResult, server } = await createPlayingClient();
  const outcome = client.attemptGoal("penalty", { isShownByCaller: true });
  await advance(GOAL_RESULT_TIMEOUT_MILLISECONDS);
  assert.deepEqual(await outcome, { status: "timeout" });
  assert.equal(getMessage(), null);

  server.cooldowns.remainingMilliseconds = { free_kick: 0, penalty: 590_000, trail: 0 };
  await sendResult(createGoalResult("scored", "penalty"));
  assert.equal(getMessage(), "GOL de pênalti!");
  assert.equal(getButton("penalty").remainingSeconds, 590);
});

test("a lost connection disables the actions, and the new one loads the cooldowns again", async () => {
  const { client, server, setConnection } = await createPlayingClient();
  const outcome = client.attemptGoal("free_kick");
  setConnection("connecting", "connection_lost");

  assert.deepEqual(await outcome, { status: "connection_lost" });
  assert.equal(getMessage(), "Reconectando...");
  for (const actionType of ["auto", "free_kick", "penalty", "trail"] as const) {
    assert.equal(getButton(actionType).appearance, "inactive");
    assert.equal(getButton(actionType).isClickable, false);
  }

  server.cooldowns.remainingMilliseconds = { free_kick: 580_000, penalty: 0, trail: 0 };
  setConnection("connected");
  // The old values are not used while the new ones are loaded.
  assert.equal(getButton("trail").isClickable, false);
  await letRequestsFinish();
  assert.equal(getButton("free_kick").remainingSeconds, 580);
  assert.equal(getButton("trail").isClickable, true);
});

test("loads the match again when it ends, and until the next one is in progress", async () => {
  const { attempts, client, requestCounts, server } = await createPlayingClient();
  await advance(ONE_HOUR_MILLISECONDS / 2 - 1);
  assert.equal(requestCounts.match, 1);

  const nextRound = {
    endsAt: new Date(Date.now() + 24 * ONE_HOUR_MILLISECONDS).toISOString(),
    startsAt: new Date(Date.now()).toISOString(),
  };
  server.match = { id: "match-2", round: nextRound, status: "pending" };
  await advance(1);
  assert.equal(getMessage(), "Nenhuma partida em andamento agora.");
  assert.equal(getButton("trail").isClickable, false);

  server.match = { id: "match-2", round: nextRound, status: "in_progress" };
  await advance(30_000);
  void client.attemptGoal("trail");
  assert.deepEqual(attempts, [["attempt_goal", { actionType: "trail", matchId: "match-2" }]]);
});

test("a player without a match has no action and no attempt", async () => {
  const testClient = createTestClient();
  testClient.server.match = null;
  testClient.client.start();
  testClient.setConnection("connected");
  await letRequestsFinish();

  assert.equal(getMessage(), "Nenhuma partida em andamento agora.");
  assert.equal(getButton("trail").isClickable, false);
  assert.deepEqual(await testClient.client.attemptGoal("trail"), { status: "not_sent" });
  assert.deepEqual(testClient.attempts, []);
});

test("loads the current match again when it is asked to, for example after a transfer", async () => {
  const { client, requestCounts, server } = await createPlayingClient();
  server.match = server.match && { ...server.match, id: "match-of-the-new-club" };
  client.refreshCurrentMatch();
  await letRequestsFinish();

  assert.equal(requestCounts.match, 2);
  assert.equal(useGameplayStore.getState().currentMatch?.id, "match-of-the-new-club");
});

test("loads the coins again when it is asked to, for example after a purchase", async () => {
  const { client, requestCounts, server } = await createPlayingClient();
  server.coins = 40;
  client.refreshCoins();
  await letRequestsFinish();

  assert.equal(requestCounts.coins, 2);
  assert.equal(useGameplayStore.getState().coins, 40);
});

test("stopping leaves no listener, request or value behind", async () => {
  const { client, listeners, requestCounts, setConnection } = await createPlayingClient();
  const outcome = client.attemptGoal("free_kick");
  client.stop();

  assert.deepEqual(await outcome, { status: "connection_lost" });
  assert.equal(listeners.size, 0);
  assert.deepEqual(useGameplayStore.getState(), INITIAL_GAMEPLAY_STATE);

  setConnection("connecting");
  setConnection("connected");
  await advance(ONE_HOUR_MILLISECONDS);
  assert.deepEqual(requestCounts, { coins: 1, cooldowns: 1, match: 1 });
  assert.deepEqual(useGameplayStore.getState(), INITIAL_GAMEPLAY_STATE);
});
