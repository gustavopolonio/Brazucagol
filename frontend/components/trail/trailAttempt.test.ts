import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { getActionBarMessage } from "../../lib/action-bar-messages.ts";
import { getActionAvailability } from "../../lib/action-availability.ts";
import { getRemainingSeconds } from "../../lib/cooldown-countdown.ts";
import { ATTEMPT_GUARD_MILLISECONDS, createGameplayClient, GOAL_RESULT_TIMEOUT_MILLISECONDS, type GameplayClient } from "../../lib/gameplay-client.ts";
import type { GoalResult } from "../../lib/socket-events.ts";
import { INITIAL_GAMEPLAY_STATE, useGameplayStore } from "../../stores/gameplayStore.ts";
import { useSocketConnectionStore } from "../../stores/socketConnectionStore.ts";
import { PENALTY_RESULT_TIMEOUT_MILLISECONDS } from "../penalty/penaltyResultDeadline.ts";
import { createTrailAttempt, type TrailAttempt } from "./trailAttempt.ts";
import { createServerTrailResultSource, type TrailResultSource } from "./trailResult.ts";
import { advanceTrailSequence, INITIAL_TRAIL_SEQUENCE, type TrailSequence, type TrailSequenceEvent } from "./trailSequence.ts";

const COOLDOWN_MILLISECONDS = 600_000;

let startedClient: GameplayClient | null = null;

async function letRequestsFinish() {
  await new Promise((resolve) => setImmediate(resolve));
}

async function advance(milliseconds: number) {
  mock.timers.tick(milliseconds);
  await letRequestsFinish();
}

function createGoalResult(status: "missed" | "scored"): GoalResult {
  return { actionType: "trail", awayGoals: 0, effectiveTotalGoals: 7, homeGoals: 1, matchId: "match-1", playerId: "player-1", playerLevel: 2, status };
}

/** The real gameplay client, connected to a server that the test plays. */
async function connectToServer() {
  const server = { remainingMilliseconds: { free_kick: 0, penalty: 0, trail: 0 } };
  const attempts: unknown[] = [];
  const listeners = new Set<(result: GoalResult) => void>();
  const { setConnection } = useSocketConnectionStore.getState();
  const client = createGameplayClient({
    api: {
      getCoins: async () => 100,
      getCooldowns: async () => ({ isAutoGoalActive: true, isVipActive: false, remainingMilliseconds: server.remainingMilliseconds }),
      getCurrentMatch: async () => ({
        id: "match-1",
        round: { endsAt: new Date(Date.now() + 3_600_000).toISOString(), startsAt: new Date(Date.now() - 3_600_000).toISOString() },
        status: "in_progress" as const,
      }),
    },
    socketClient: {
      connect: () => setConnection("connecting"),
      disconnect: () => setConnection("disconnected"),
      emit: (_eventName, ...payload) => attempts.push(...payload) > 0,
      on: (_eventName, listener) => {
        listeners.add(listener as (result: GoalResult) => void);
        return () => listeners.clear();
      },
    },
  });
  startedClient = client;
  client.start();
  setConnection("connected");
  await letRequestsFinish();

  return {
    attempts,
    client,
    server,
    setConnection,
    sendResult: async (result: GoalResult) => {
      listeners.forEach((listener) => listener(result));
      await letRequestsFinish();
    },
  };
}

function openScene(resultSource: TrailResultSource) {
  let sequence: TrailSequence = INITIAL_TRAIL_SEQUENCE;
  const sendEvent = (event: TrailSequenceEvent) => {
    sequence = advanceTrailSequence(sequence, event);
  };
  const endPass = () => sendEvent({ type: "phaseEnded", phase: "passing" });
  const attempt: TrailAttempt = createTrailAttempt({ resultSource, getSequence: () => sequence, sendEvent });

  return {
    attempt,
    getSequence: () => sequence,
    sendEvent,
    endPass,
    pickAndPass: (pieceId: string) => {
      void attempt.pickPiece(pieceId);
      endPass();
    },
  };
}

function getMessage(): string | null {
  return getActionBarMessage(useGameplayStore.getState(), useSocketConnectionStore.getState())?.text ?? null;
}

function isTrailBlocked(): boolean {
  return getActionAvailability("trail", useGameplayStore.getState(), useSocketConnectionStore.getState().status).isBlocked;
}

beforeEach(() => mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: Date.UTC(2026, 0, 1) }));

afterEach(() => {
  startedClient?.stop();
  startedClient = null;
  useSocketConnectionStore.getState().setConnection("disconnected");
  mock.timers.reset();
});

test("nothing is sent until the first pick, which sends one attempt without the piece, and the other picks send nothing", async () => {
  const { attempts, client, sendResult } = await connectToServer();
  const { attempt, endPass, getSequence, pickAndPass } = openScene(createServerTrailResultSource(() => client));
  void attempt.pickPiece("attack-1");
  assert.deepEqual([getSequence().phase, attempts], ["ready", []]);

  // A double click, and one more piece before the answer.
  void attempt.pickPiece("defence-1");
  void attempt.pickPiece("defence-1");
  void attempt.pickPiece("defence-2");
  assert.deepEqual([getSequence().phase, getSequence().pickedPieceIds], ["waiting", ["defence-1"]]);
  assert.deepEqual(attempts, [{ actionType: "trail", matchId: "match-1" }]);

  await sendResult(createGoalResult("scored"));
  assert.deepEqual([getSequence().phase, getSequence().isGoal, getSequence().wrongStepIndex], ["passing", true, null]);
  endPass();
  for (const pieceId of ["midfield-2", "attack-3"]) {
    // The trail is available and the guard of the client is over, so only the scene can stop a second attempt.
    await advance(ATTEMPT_GUARD_MILLISECONDS);
    assert.equal(isTrailBlocked(), false);
    pickAndPass(pieceId);
    assert.equal(attempts.length, 1);
  }
  assert.equal(getSequence().phase, "shot");
});

test("the three picks ask for one result", async () => {
  let requestCount = 0;
  const { attempt, endPass, getSequence, pickAndPass } = openScene({
    hasOwnTimeLimit: true,
    requestResult: async () => {
      requestCount += 1;
      return { result: { outcome: "goal" }, showInActionBar: () => {} };
    },
  });
  await attempt.pickPiece("defence-1");
  endPass();
  ["midfield-1", "attack-1"].forEach(pickAndPass);
  assert.deepEqual([getSequence().phase, requestCount], ["shot", 1]);
});

test("a miss of the server has one wrong step", async () => {
  const { client, sendResult } = await connectToServer();
  const { attempt, getSequence } = openScene(createServerTrailResultSource(() => client));
  void attempt.pickPiece("defence-1");
  await sendResult(createGoalResult("missed"));
  assert.equal(getSequence().isGoal, false);
  assert.ok([0, 1, 2].includes(getSequence().wrongStepIndex ?? -1));
});

test("a scene that is closed before the first pick sends nothing, says nothing and leaves the action available", async () => {
  const { attempts, client } = await connectToServer();
  const { attempt, getSequence, sendEvent } = openScene(createServerTrailResultSource(() => client));
  sendEvent({ type: "closeRequested" });
  await attempt.pickPiece("defence-1");
  assert.equal(getSequence().phase, "closing");
  attempt.cancel();
  await attempt.pickPiece("defence-1");

  // Gone without the closing animation, like when the screen changes.
  const goneScene = openScene(createServerTrailResultSource(() => client));
  goneScene.attempt.cancel();
  await goneScene.attempt.pickPiece("defence-1");
  assert.equal(goneScene.getSequence().phase, "ready");
  assert.deepEqual(attempts, []);
  assert.deepEqual([getMessage(), isTrailBlocked()], [null, false]);
});

test("closed in the middle of the move: the bar has the goal and the new cooldown", async () => {
  const { client, sendResult, server } = await connectToServer();
  const { attempt, endPass, sendEvent } = openScene(createServerTrailResultSource(() => client));
  void attempt.pickPiece("defence-1");
  server.remainingMilliseconds = { free_kick: 0, penalty: 0, trail: COOLDOWN_MILLISECONDS };
  await sendResult(createGoalResult("scored"));
  endPass();
  assert.equal(getMessage(), null);

  sendEvent({ type: "closeRequested" });
  attempt.cancel();
  attempt.cancel();
  assert.equal(getMessage(), "GOL de tiki-taka!");
  assert.equal(getRemainingSeconds(useGameplayStore.getState().cooldownDeadlines?.trail ?? 0), COOLDOWN_MILLISECONDS / 1000);
});

test("closed before the answer: the bar waits for it, and shows it", async () => {
  const { attempts, client, sendResult } = await connectToServer();
  const { attempt, getSequence } = openScene(createServerTrailResultSource(() => client));
  void attempt.pickPiece("defence-1");
  attempt.cancel();
  assert.equal(getMessage(), null);
  assert.equal(isTrailBlocked(), true);

  await sendResult(createGoalResult("missed"));
  assert.equal(getMessage(), "Não foi gol desta vez.");
  assert.equal(getSequence().phase, "waiting");
  assert.equal(attempts.length, 1);
});

test("closed after it told the result: the bar does not repeat it", async () => {
  const { client, sendResult } = await connectToServer();
  const { attempt, endPass, getSequence, pickAndPass, sendEvent } = openScene(createServerTrailResultSource(() => client));
  void attempt.pickPiece("defence-1");
  await sendResult(createGoalResult("scored"));
  endPass();
  ["midfield-2", "attack-3"].forEach(pickAndPass);
  sendEvent({ type: "phaseEnded", phase: "shot" });
  assert.equal(getSequence().phase, "result");
  attempt.cancel();
  assert.equal(getMessage(), null);
});

test("an answer without a result is a failure of the scene, with the text of the bar when there is a better one", async () => {
  const { client, sendResult } = await connectToServer();
  const { attempt, getSequence } = openScene(createServerTrailResultSource(() => client));
  void attempt.pickPiece("defence-1");
  await sendResult({ status: "cooldown", ttlRemainingSeconds: 95 });
  assert.deepEqual([getSequence().phase, getSequence().failureText], ["failed", "Aguarde 1:35 para tentar de novo."]);
  attempt.cancel();
  assert.equal(getMessage(), null);
});

test("no answer in 8 s, or a lost connection, is a neutral failure, and a late goal goes to the bar", async () => {
  const { client, sendResult, setConnection } = await connectToServer();
  const lateScene = openScene(createServerTrailResultSource(() => client));
  void lateScene.attempt.pickPiece("defence-1");
  await advance(GOAL_RESULT_TIMEOUT_MILLISECONDS);
  assert.deepEqual([lateScene.getSequence().phase, lateScene.getSequence().failureText], ["failed", null]);
  await sendResult(createGoalResult("scored"));
  assert.equal(lateScene.getSequence().phase, "failed");
  assert.equal(getMessage(), "GOL de tiki-taka!");

  await advance(COOLDOWN_MILLISECONDS);
  const disconnectedScene = openScene(createServerTrailResultSource(() => client));
  void disconnectedScene.attempt.pickPiece("defence-1");
  setConnection("connecting");
  await letRequestsFinish();
  assert.deepEqual([disconnectedScene.getSequence().phase, disconnectedScene.getSequence().failureText], ["failed", null]);
});

test("an action that is not available sends nothing and fails", async () => {
  const { attempts, client, server, setConnection } = await connectToServer();
  server.remainingMilliseconds = { free_kick: 0, penalty: 0, trail: COOLDOWN_MILLISECONDS };
  setConnection("connecting");
  setConnection("connected");
  await letRequestsFinish();

  for (const getClient of [() => client, () => null]) {
    const { attempt, getSequence } = openScene(createServerTrailResultSource(getClient));
    await attempt.pickPiece("defence-1");
    assert.equal(getSequence().phase, "failed");
  }
  assert.deepEqual(attempts, []);
});

test("a scene that closes because the player left puts no message in the store of the next one", async () => {
  const { client } = await connectToServer();
  const { attempt } = openScene(createServerTrailResultSource(() => client));
  void attempt.pickPiece("defence-1");
  client.stop();
  attempt.cancel();
  await letRequestsFinish();
  assert.deepEqual(useGameplayStore.getState(), INITIAL_GAMEPLAY_STATE);
});

test("a source with its own limit has no second clock", async () => {
  const { attempt, getSequence } = openScene({ hasOwnTimeLimit: true, requestResult: () => new Promise(() => {}) });
  void attempt.pickPiece("defence-1");
  await advance(PENALTY_RESULT_TIMEOUT_MILLISECONDS * 2);
  assert.equal(getSequence().phase, "waiting");
});

test("a source without its own limit fails after 8 s, or when it rejects", async () => {
  const silentScene = openScene({ hasOwnTimeLimit: false, requestResult: () => new Promise(() => {}) });
  void silentScene.attempt.pickPiece("defence-1");
  await advance(PENALTY_RESULT_TIMEOUT_MILLISECONDS - 1);
  assert.equal(silentScene.getSequence().phase, "waiting");
  await advance(1);
  assert.equal(silentScene.getSequence().phase, "failed");

  const failingScene = openScene({ hasOwnTimeLimit: false, requestResult: () => Promise.reject(new Error("No result")) });
  await failingScene.attempt.pickPiece("defence-1");
  assert.equal(failingScene.getSequence().phase, "failed");
});
