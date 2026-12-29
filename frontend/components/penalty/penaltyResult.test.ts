import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { getActionBarMessage } from "../../lib/action-bar-messages.ts";
import { getRemainingSeconds } from "../../lib/cooldown-countdown.ts";
import type { CurrentMatch } from "../../lib/gameplay-api.ts";
import { createGameplayClient, GOAL_RESULT_TIMEOUT_MILLISECONDS, type GameplayClient } from "../../lib/gameplay-client.ts";
import type { GoalActionType, GoalResult, ManualGoalActionType } from "../../lib/socket-events.ts";
import { INITIAL_GAMEPLAY_STATE, useGameplayStore } from "../../stores/gameplayStore.ts";
import { useSocketConnectionStore } from "../../stores/socketConnectionStore.ts";
import { getKickChoice, getKickCooldownDeadline, isKickJustUsed } from "./kickChoice.ts";
import { createPenaltyAttempt, type PenaltyAttempt } from "./penaltyAttempt.ts";
import { createServerPenaltyResultSource, getPenaltyResult, type PenaltyResultSource } from "./penaltyResult.ts";
import type { KickActionId } from "./penaltyKickTypes.ts";
import { PENALTY_RESULT_TIMEOUT_MILLISECONDS } from "./penaltyResultDeadline.ts";
import { advancePenaltySequence, canClosePenalty, INITIAL_PENALTY_SEQUENCE, type PenaltySequence, type PenaltySequenceEvent } from "./penaltySequence.ts";

const ACTION_TYPES: ManualGoalActionType[] = ["penalty", "free_kick", "trail"];
// The actions that have a scene, with the text of their goal in the bar.
const KICK_GOAL_TEXTS: Record<KickActionId, string> = { penalty: "GOL de pênalti!", free_kick: "GOL de falta!" };
const KICK_ACTION_IDS = Object.keys(KICK_GOAL_TEXTS) as KickActionId[];
const COOLDOWN_MILLISECONDS = 600_000;

let startedClient: GameplayClient | null = null;

async function letRequestsFinish() {
  await new Promise((resolve) => setImmediate(resolve));
}

async function advance(milliseconds: number) {
  mock.timers.tick(milliseconds);
  await letRequestsFinish();
}

function createGoalResult(status: "missed" | "scored", actionType: GoalActionType): GoalResult {
  return { actionType, awayGoals: 0, effectiveTotalGoals: 7, homeGoals: 1, matchId: "match-1", playerId: "player-1", playerLevel: 2, status };
}

/** The real gameplay client, connected to a server that the test plays. */
async function connectToServer() {
  const server = { coins: 100, remainingMilliseconds: { free_kick: 0, penalty: 0, trail: 0 } };
  const attempts: unknown[] = [];
  const listeners = new Set<(result: GoalResult) => void>();
  const { setConnection } = useSocketConnectionStore.getState();
  const match: CurrentMatch = {
    id: "match-1",
    round: { endsAt: new Date(Date.now() + 3_600_000).toISOString(), startsAt: new Date(Date.now() - 3_600_000).toISOString() },
    status: "in_progress",
  };
  const client = createGameplayClient({
    api: {
      getCoins: async () => server.coins,
      getCooldowns: async () => ({ isAutoGoalActive: true, isVipActive: false, remainingMilliseconds: server.remainingMilliseconds }),
      getCurrentMatch: async () => match,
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

/** What the hook of the scene does, without React. */
function openScene(resultSource: PenaltyResultSource, actionType: ManualGoalActionType = "penalty") {
  const scene = {
    sequence: INITIAL_PENALTY_SEQUENCE as PenaltySequence,
    eventTypes: [] as string[],
    attempt: undefined as unknown as PenaltyAttempt,
    sendEvent: (event: PenaltySequenceEvent) => {
      scene.eventTypes.push(event.type);
      scene.sequence = advancePenaltySequence(scene.sequence, event);
    },
  };
  scene.attempt = createPenaltyAttempt({ actionType, resultSource, getSequence: () => scene.sequence, sendEvent: scene.sendEvent });
  scene.sendEvent({ type: "sceneReady", kickMoments: {} });
  return scene;
}

async function openSceneWithServer(actionType: ManualGoalActionType = "penalty") {
  const connection = await connectToServer();
  return { ...connection, scene: openScene(createServerPenaltyResultSource(() => connection.client), actionType) };
}

function getBarMessage() {
  return getActionBarMessage(useGameplayStore.getState(), useSocketConnectionStore.getState())?.text ?? null;
}

/** Whether the player can choose now, by the same functions as the scene. */
function getSceneChoice(actionId: KickActionId, { kickTypeId }: PenaltySequence) {
  const gameplay = useGameplayStore.getState();
  const remainingSeconds = getRemainingSeconds(getKickCooldownDeadline(actionId, gameplay) ?? 0);
  return getKickChoice(actionId, { hasChosen: kickTypeId !== null, isJustUsed: isKickJustUsed(actionId, gameplay), remainingSeconds });
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: Date.UTC(2026, 0, 1) });
  useGameplayStore.setState(INITIAL_GAMEPLAY_STATE);
  useSocketConnectionStore.getState().setConnection("disconnected");
});

afterEach(() => {
  startedClient?.stop();
  startedClient = null;
  mock.timers.reset();
});

test("result: only the server says goal or no goal, for every action", () => {
  for (const actionType of ACTION_TYPES) {
    for (const draw of [0, 0.3, 0.59, 0.6, 0.99]) {
      assert.deepEqual(getPenaltyResult(actionType, createGoalResult("scored", actionType), draw), { outcome: "goal" });
      assert.deepEqual(getPenaltyResult(actionType, createGoalResult("missed", actionType), draw), { outcome: draw < 0.6 ? "saved" : "missed" });
    }
  }
});

test("result: the answers without a kick have their own text, or the neutral one of the scene", () => {
  const getFailureText = (attemptOutcome: Parameters<typeof getPenaltyResult>[1]) => {
    const result = getPenaltyResult("penalty", attemptOutcome, 0);
    assert.equal(result.outcome, null);
    return result.outcome === null ? result.failureText : undefined;
  };
  assert.equal(getFailureText({ status: "cooldown", ttlRemainingSeconds: 95 }), "Aguarde 1:35 para tentar de novo.");
  assert.equal(getFailureText({ status: "cooldown_unavailable" }), "Jogada indisponível agora. Tente novamente em instantes.");
  assert.equal(getFailureText({ status: "match_not_in_progress" }), "Nenhuma partida em andamento agora.");
  assert.equal(getFailureText({ status: "offline" }), "Você estava fora de campo. Voltando ao jogo...");
  for (const status of ["connection_lost", "error", "not_sent", "timeout"] as const) assert.equal(getFailureText({ status }), null);
});

test("attempt: nothing is sent when the scene opens or is closed without choosing", async () => {
  const { attempts, scene } = await openSceneWithServer();
  await advance(60_000);
  scene.sendEvent({ type: "closeRequested" });
  await scene.attempt.chooseKick("left");
  scene.attempt.cancel();
  assert.equal(scene.sequence.phase, "closing");
  assert.deepEqual(attempts, []);
});

for (const actionType of ACTION_TYPES) {
  test(`attempt: choosing sends one "${actionType}" of the current match, without the direction`, async () => {
    const { attempts, scene, sendResult } = await openSceneWithServer(actionType);
    void scene.attempt.chooseKick("left");
    void scene.attempt.chooseKick("left");
    void scene.attempt.chooseKick("right");
    assert.deepEqual(attempts, [{ actionType, matchId: "match-1" }]);
    assert.equal(scene.sequence.phase, "choosing");
    assert.equal(canClosePenalty(scene.sequence), false);

    await sendResult(createGoalResult("scored", actionType));
    assert.deepEqual([scene.sequence.phase, scene.sequence.outcome, scene.sequence.kickTypeId], ["kick", "goal", "left"]);
    void scene.attempt.chooseKick("right");
    assert.equal(attempts.length, 1);
  });
}

for (const actionId of KICK_ACTION_IDS) {
  test(`attempt, ${actionId}: a goal leaves the bar with the values of the server, and only the scene shows the result`, async () => {
    const { scene, sendResult, server } = await openSceneWithServer(actionId);
    void scene.attempt.chooseKick("center");
    server.coins = 110;
    server.remainingMilliseconds = { ...server.remainingMilliseconds, [actionId]: COOLDOWN_MILLISECONDS };
    await sendResult(createGoalResult("scored", actionId));

    const { coins, cooldownDeadlines, totalGoals } = useGameplayStore.getState();
    assert.deepEqual([coins, cooldownDeadlines?.[actionId], totalGoals], [110, Date.now() + COOLDOWN_MILLISECONDS, 7]);
    assert.equal(getBarMessage(), null);
  });
}

for (const actionId of KICK_ACTION_IDS) {
  test(`attempt, ${actionId}: a miss of the server is never a goal in the scene`, async () => {
    const { scene, sendResult } = await openSceneWithServer(actionId);
    void scene.attempt.chooseKick("center");
    await sendResult(createGoalResult("missed", actionId));
    assert.equal(scene.sequence.phase, "kick");
    assert.ok(scene.sequence.outcome === "saved" || scene.sequence.outcome === "missed");
  });
}

const RESULTS_WITHOUT_KICK: GoalResult[] = [
  { status: "cooldown", ttlRemainingSeconds: 95 },
  { status: "cooldown_unavailable" },
  { status: "error" },
  { status: "match_not_in_progress" },
  { status: "offline" },
];

for (const actionId of KICK_ACTION_IDS) {
  for (const result of RESULTS_WITHOUT_KICK) {
    test(`attempt, ${actionId}: "${result.status}" plays no kick and lets the player leave`, async () => {
      const { scene, sendResult } = await openSceneWithServer(actionId);
      void scene.attempt.chooseKick("left");
      await sendResult(result);
      assert.deepEqual([scene.sequence.phase, scene.sequence.outcome], ["failed", null]);
      assert.equal(scene.sequence.failureText === null, result.status === "error");
      assert.equal(canClosePenalty(scene.sequence), true);
    });
  }
}

for (const actionId of KICK_ACTION_IDS) {
  test(`attempt, ${actionId}: without an answer the scene fails in eight seconds, and the late result goes to the bar once`, async () => {
    const { attempts, scene, sendResult, server } = await openSceneWithServer(actionId);
    void scene.attempt.chooseKick("left");
    await advance(GOAL_RESULT_TIMEOUT_MILLISECONDS - 1);
    assert.equal(scene.sequence.phase, "choosing");
    await advance(1);
    assert.deepEqual([scene.sequence.phase, scene.sequence.failureText], ["failed", null]);

    server.coins = 110;
    server.remainingMilliseconds = { ...server.remainingMilliseconds, [actionId]: COOLDOWN_MILLISECONDS };
    await sendResult(createGoalResult("scored", actionId));
    assert.equal(scene.sequence.phase, "failed");
    assert.deepEqual(scene.eventTypes, ["sceneReady", "kickChosen", "resultFailed"]);
    assert.equal(getBarMessage(), KICK_GOAL_TEXTS[actionId]);
    const { coins, cooldownDeadlines } = useGameplayStore.getState();
    assert.deepEqual([coins, cooldownDeadlines?.[actionId]], [110, Date.now() + COOLDOWN_MILLISECONDS]);
    assert.equal(attempts.length, 1);
  });
}

test("attempt: a result just after the eight seconds is never lost between two clocks", async () => {
  const { scene, sendResult } = await openSceneWithServer();
  void scene.attempt.chooseKick("left");
  // The timers are late: the deadline has passed, but nobody noticed it yet.
  mock.timers.setTime(Date.now() + GOAL_RESULT_TIMEOUT_MILLISECONDS + 100);
  scene.attempt.checkDeadline();
  await sendResult(createGoalResult("scored", "penalty"));
  assert.deepEqual([scene.sequence.phase, scene.sequence.outcome], ["kick", "goal"]);
  assert.equal(getBarMessage(), null);
});

test("attempt: a lost connection and an action that is not available fail at once", async () => {
  const { attempts, client, scene, setConnection } = await openSceneWithServer();
  void scene.attempt.chooseKick("left");
  setConnection("connecting", "connection_lost");
  await letRequestsFinish();
  assert.deepEqual([scene.sequence.phase, scene.sequence.failureText], ["failed", null]);

  const secondScene = openScene(createServerPenaltyResultSource(() => client));
  await secondScene.attempt.chooseKick("left");
  assert.equal(secondScene.sequence.phase, "failed");
  assert.equal(attempts.length, 1);

  const sceneWithoutClient = openScene(createServerPenaltyResultSource(() => null));
  await sceneWithoutClient.attempt.chooseKick("left");
  assert.equal(sceneWithoutClient.sequence.phase, "failed");
});

for (const actionId of KICK_ACTION_IDS) {
  test(`other tabs, ${actionId}: the goal of another action is not shown as this kick`, async () => {
    const { scene, sendResult } = await openSceneWithServer(actionId);
    void scene.attempt.chooseKick("left");
    await sendResult(createGoalResult("scored", actionId === "penalty" ? "free_kick" : "penalty"));
    await sendResult(createGoalResult("scored", "auto"));
    assert.equal(scene.sequence.phase, "choosing");
    await sendResult(createGoalResult("missed", actionId));
    assert.equal(scene.sequence.phase, "kick");
    assert.notEqual(scene.sequence.outcome, "goal");
  });
}

for (const actionId of KICK_ACTION_IDS) {
  test(`other tabs, ${actionId}: an answer without an action plays no kick, and the real result still gets to the bar`, async () => {
    const { scene, sendResult } = await openSceneWithServer(actionId);
    void scene.attempt.chooseKick("left");
    await sendResult({ status: "cooldown", ttlRemainingSeconds: 300 });
    await sendResult(createGoalResult("scored", actionId));
    assert.deepEqual([scene.sequence.phase, scene.sequence.outcome], ["failed", null]);
    assert.equal(getBarMessage(), KICK_GOAL_TEXTS[actionId]);
  });
}

for (const actionId of KICK_ACTION_IDS) {
  test(`other tabs, ${actionId}: an action used before the choice locks it until its cooldown ends, and nothing is sent`, async () => {
    const { attempts, scene, sendResult, server } = await openSceneWithServer(actionId);
    assert.deepEqual(getSceneChoice(actionId, scene.sequence), { cooldownText: null, isLocked: false });

    server.remainingMilliseconds = { ...server.remainingMilliseconds, [actionId]: COOLDOWN_MILLISECONDS };
    const resultIsHandled = sendResult(createGoalResult("scored", actionId));
    // The new cooldown is still loading.
    assert.deepEqual(getSceneChoice(actionId, scene.sequence), { cooldownText: "Aguarde para tentar de novo.", isLocked: true });
    await resultIsHandled;
    assert.deepEqual(getSceneChoice(actionId, scene.sequence), { cooldownText: "Aguarde 10:00 para tentar de novo.", isLocked: true });
    await advance(COOLDOWN_MILLISECONDS - 1);
    assert.deepEqual(getSceneChoice(actionId, scene.sequence), { cooldownText: "Aguarde 0:01 para tentar de novo.", isLocked: true });
    assert.deepEqual([scene.sequence.phase, canClosePenalty(scene.sequence), attempts.length], ["choosing", true, 0]);
    // The bar counts down to the same deadline.
    assert.equal(useGameplayStore.getState().cooldownDeadlines?.[actionId], Date.now() + 1);

    await advance(1);
    assert.deepEqual(getSceneChoice(actionId, scene.sequence), { cooldownText: null, isLocked: false });
    void scene.attempt.chooseKick("left");
    assert.deepEqual(attempts, [{ actionType: actionId, matchId: "match-1" }]);
  });

  test(`other tabs, ${actionId}: another action used before the choice does not lock this one`, async () => {
    const otherActionId = actionId === "penalty" ? "free_kick" : "penalty";
    const { scene, sendResult, server } = await openSceneWithServer(actionId);
    server.remainingMilliseconds = { ...server.remainingMilliseconds, [otherActionId]: COOLDOWN_MILLISECONDS };
    const resultIsHandled = sendResult(createGoalResult("missed", otherActionId));
    assert.equal(getSceneChoice(actionId, scene.sequence).isLocked, false);
    await resultIsHandled;
    assert.equal(getSceneChoice(actionId, scene.sequence).isLocked, false);
    assert.equal(getSceneChoice(otherActionId, scene.sequence).isLocked, true);
  });

  test(`other tabs, ${actionId}: a cooldown after the choice does not change it`, async () => {
    const { scene, sendResult, server } = await openSceneWithServer(actionId);
    void scene.attempt.chooseKick("left");
    server.remainingMilliseconds = { ...server.remainingMilliseconds, [actionId]: COOLDOWN_MILLISECONDS };
    await sendResult(createGoalResult("scored", actionId));
    assert.deepEqual(getSceneChoice(actionId, scene.sequence), { cooldownText: null, isLocked: true });
    assert.deepEqual([scene.sequence.phase, scene.sequence.kickTypeId], ["kick", "left"]);
  });

  test(`other tabs, ${actionId}: a lost connection without a cooldown does not lock the choice`, async () => {
    const { scene, setConnection } = await openSceneWithServer(actionId);
    setConnection("connecting", "connection_lost");
    assert.deepEqual(getSceneChoice(actionId, scene.sequence), { cooldownText: null, isLocked: false });
  });
}

test("other tabs: the same kick at the same moment shows the one result that the server accepted, once", async () => {
  const { scene, sendResult } = await openSceneWithServer();
  void scene.attempt.chooseKick("left");
  await sendResult(createGoalResult("scored", "penalty"));
  // The attempt of this tab lost the race.
  await sendResult({ status: "cooldown", ttlRemainingSeconds: 600 });
  assert.deepEqual([scene.sequence.phase, scene.sequence.outcome], ["kick", "goal"]);
  assert.deepEqual(scene.eventTypes, ["sceneReady", "kickChosen", "resultReceived"]);
  assert.equal(getBarMessage(), null);
});

test("mock: a result without its own time limit is stopped by the deadline of the scene", async () => {
  const scene = openScene({ hasOwnTimeLimit: false, requestResult: () => new Promise(() => {}) });
  void scene.attempt.chooseKick("left");
  await advance(PENALTY_RESULT_TIMEOUT_MILLISECONDS - 1);
  assert.equal(scene.sequence.phase, "choosing");
  await advance(1);
  assert.deepEqual([scene.sequence.phase, scene.sequence.failureText], ["failed", null]);
});

test("mock: its outcome is shown as it is, and its failure with the neutral text", async () => {
  for (const outcome of ["goal", "saved", "missed"] as const) {
    const scene = openScene({ hasOwnTimeLimit: false, requestResult: async () => ({ outcome }) });
    await scene.attempt.chooseKick("left");
    await advance(60_000);
    assert.deepEqual([scene.sequence.phase, scene.sequence.outcome], ["kick", outcome]);
  }
  const failedScene = openScene({ hasOwnTimeLimit: false, requestResult: () => Promise.reject(new Error("Forced")) });
  await failedScene.attempt.chooseKick("left");
  assert.deepEqual([failedScene.sequence.phase, failedScene.sequence.failureText], ["failed", null]);
});

test("attempt: a result after the scene is gone changes nothing in it", async () => {
  const { scene, sendResult } = await openSceneWithServer();
  void scene.attempt.chooseKick("left");
  scene.attempt.cancel();
  await sendResult(createGoalResult("scored", "penalty"));
  assert.deepEqual(scene.eventTypes, ["sceneReady", "kickChosen"]);
  assert.equal(useGameplayStore.getState().totalGoals, 7);
});
