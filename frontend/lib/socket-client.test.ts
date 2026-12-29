import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, mock, test } from "node:test";

import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { HEARTBEAT_INTERVAL_MILLISECONDS } from "./heartbeat.ts";
import { createGameSocketClient, type GameSocket, type SessionCheck } from "./socket-client.ts";
import type { GoalResult } from "./socket-events.ts";

/** The parts of a socket.io-client socket that the client uses. The test plays the server. */
class FakeSocket {
  active = false;
  connectCount = 0;
  connected = false;
  events = new EventEmitter();
  io = new EventEmitter();
  sentEvents: unknown[][] = [];

  connect() {
    this.active = true;
    this.connectCount += 1;
  }

  disconnect() {
    const wasConnected = this.connected;
    this.active = false;
    this.connected = false;

    if (wasConnected) {
      this.events.emit("disconnect", "io client disconnect");
    }
  }

  emit(...sentEvent: unknown[]) {
    this.sentEvents.push(sentEvent);
  }

  off(eventName: string, listener: () => void) {
    this.events.off(eventName, listener);
  }

  on(eventName: string, listener: () => void) {
    this.events.on(eventName, listener);
  }

  acceptConnection() {
    this.connected = true;
    this.events.emit("connect");
  }

  loseConnection() {
    this.connected = false;
    this.events.emit("disconnect", "transport close");
  }

  rejectConnection() {
    this.active = false;
    this.connected = false;
    this.events.emit("disconnect", "io server disconnect");
  }
}

function createTestClient() {
  const socket = new FakeSocket();
  const session: { check: SessionCheck; checkCount: number } = { check: "valid", checkCount: 0 };
  const statuses: string[] = [];
  let createdSocketCount = 0;

  const client = createGameSocketClient({
    checkSession: async () => {
      session.checkCount += 1;
      return session.check;
    },
    createSocket: () => {
      createdSocketCount += 1;
      return socket as unknown as GameSocket;
    },
    setConnection: (status, lastError) => {
      statuses.push(status);
      useSocketConnectionStore.getState().setConnection(status, lastError);
    },
  });

  return { client, getCreatedSocketCount: () => createdSocketCount, session, socket, statuses };
}

function getConnection() {
  const { lastError, status } = useSocketConnectionStore.getState();
  return { lastError, status };
}

/** Advances the timers and lets the session check that they started finish. */
async function advance(milliseconds: number) {
  mock.timers.tick(milliseconds);
  await new Promise((resolve) => setImmediate(resolve));
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"] });
  useSocketConnectionStore.getState().setConnection("disconnected");
});

afterEach(() => mock.timers.reset());

test("one socket goes through connecting, connected and disconnected", () => {
  const { client, getCreatedSocketCount, socket, statuses } = createTestClient();
  assert.equal(getCreatedSocketCount(), 0);

  client.connect();
  client.connect();
  assert.equal(socket.connectCount, 1);
  socket.acceptConnection();
  client.disconnect();
  client.connect();

  assert.equal(getCreatedSocketCount(), 1);
  assert.deepEqual(statuses, ["connecting", "connected", "disconnected", "connecting"]);
});

test("a lost connection is left to socket.io and recovers", () => {
  const { client, socket } = createTestClient();
  client.connect();

  socket.events.emit("connect_error", new Error("xhr poll error"));
  assert.deepEqual(getConnection(), { lastError: "server_unreachable", status: "connecting" });

  socket.acceptConnection();
  assert.deepEqual(getConnection(), { lastError: null, status: "connected" });

  socket.loseConnection();
  assert.deepEqual(getConnection(), { lastError: "connection_lost", status: "connecting" });

  socket.acceptConnection();
  assert.deepEqual(getConnection(), { lastError: null, status: "connected" });
  assert.equal(socket.connectCount, 1);
});

test("a rejected socket connects again only after checking the session, with growing delays", async () => {
  const { client, session, socket } = createTestClient();
  client.connect();

  for (const [rejectionIndex, delay] of [2_000, 10_000, 30_000, 60_000, 60_000].entries()) {
    socket.acceptConnection();
    socket.rejectConnection();
    assert.deepEqual(getConnection(), { lastError: "rejected_by_server", status: "rejected" });

    await advance(delay - 1);
    assert.equal(session.checkCount, rejectionIndex);

    await advance(1);
    assert.equal(session.checkCount, rejectionIndex + 1);
    assert.equal(socket.connectCount, rejectionIndex + 2);
    assert.equal(getConnection().status, "connecting");
  }

  // A connection that lasted was accepted: the delays start again.
  socket.acceptConnection();
  await advance(30_000);
  socket.rejectConnection();
  await advance(2_000);
  assert.equal(getConnection().status, "connecting");
});

test("a refused handshake is a rejection", () => {
  const { client, socket } = createTestClient();
  client.connect();

  socket.active = false;
  socket.events.emit("connect_error", new Error("Unauthorized"));

  assert.deepEqual(getConnection(), { lastError: "rejected_by_server", status: "rejected" });
});

test("a rejected socket without a valid session stays closed", async () => {
  const { client, session, socket } = createTestClient();
  client.connect();
  socket.rejectConnection();

  session.check = "unknown";
  await advance(2_000);
  assert.equal(session.checkCount, 1);

  session.check = "invalid";
  await advance(10_000);
  await advance(600_000);

  assert.equal(session.checkCount, 2);
  assert.equal(socket.connectCount, 1);
  assert.equal(getConnection().status, "rejected");
});

test("disconnecting cancels the retry of a rejected socket, even during the session check", async () => {
  const { client, session, socket } = createTestClient();
  client.connect();
  socket.rejectConnection();
  client.disconnect();
  await advance(600_000);
  assert.equal(session.checkCount, 0);

  client.connect();
  socket.rejectConnection();
  mock.timers.tick(2_000);
  client.disconnect();
  await advance(600_000);

  assert.equal(session.checkCount, 1);
  assert.equal(socket.connectCount, 2);
  assert.deepEqual(getConnection(), { lastError: null, status: "disconnected" });
});

test("sends a heartbeat every 30 s while connected, and leaves no timer behind", async () => {
  const { client, socket } = createTestClient();
  client.connect();
  await advance(HEARTBEAT_INTERVAL_MILLISECONDS * 2);
  assert.deepEqual(socket.sentEvents, []);

  socket.acceptConnection();
  await advance(HEARTBEAT_INTERVAL_MILLISECONDS - 1);
  assert.deepEqual(socket.sentEvents, []);
  await advance(1);
  await advance(HEARTBEAT_INTERVAL_MILLISECONDS);
  assert.deepEqual(socket.sentEvents, [["heartbeat"], ["heartbeat"]]);

  socket.loseConnection();
  await advance(HEARTBEAT_INTERVAL_MILLISECONDS * 5);
  assert.equal(socket.sentEvents.length, 2);

  socket.acceptConnection();
  await advance(HEARTBEAT_INTERVAL_MILLISECONDS);
  assert.equal(socket.sentEvents.length, 3);

  // What the provider does when it unmounts and on logout. The socket is left connected here, so that a
  // timer still running would be seen.
  const clearIntervalSpy = mock.method(globalThis, "clearInterval");
  client.disconnect();
  assert.equal(clearIntervalSpy.mock.callCount(), 1);
  clearIntervalSpy.mock.restore();
  socket.connected = true;
  await advance(HEARTBEAT_INTERVAL_MILLISECONDS * 5);
  assert.equal(socket.sentEvents.length, 3);
});

test("a server ping sends the heartbeat of a timer that the browser delayed", () => {
  // Only the clock is moved by the test, as in a hidden tab: the timer of the heartbeat does not run.
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"] });

  const { client, socket } = createTestClient();
  client.connect();
  socket.acceptConnection();

  mock.timers.tick(25_000);
  socket.io.emit("ping");
  assert.deepEqual(socket.sentEvents, []);

  mock.timers.tick(25_000);
  socket.io.emit("ping");
  socket.io.emit("ping");
  assert.deepEqual(socket.sentEvents, [["heartbeat"]]);

  client.disconnect();
  mock.timers.tick(50_000);
  socket.io.emit("ping");
  assert.equal(socket.sentEvents.length, 1);
});

test("events are sent only while connected", () => {
  const { client, socket } = createTestClient();
  const attempt = { actionType: "penalty", matchId: "match-1" } as const;

  assert.equal(client.emit("attempt_goal", attempt), false);
  client.connect();
  assert.equal(client.emit("attempt_goal", attempt), false);
  socket.acceptConnection();
  assert.equal(client.emit("attempt_goal", attempt), true);

  assert.deepEqual(socket.sentEvents, [["attempt_goal", attempt]]);
});

test("listeners can be added before connecting and are removed", () => {
  const { client, socket } = createTestClient();
  const results: GoalResult[] = [];
  const saveResult = (result: GoalResult) => void results.push(result);
  const missedMatch: GoalResult = { status: "match_not_in_progress" };

  const removeListener = client.on("goal_result", saveResult);
  socket.events.emit("goal_result", missedMatch);
  removeListener();
  socket.events.emit("goal_result", missedMatch);
  assert.deepEqual(results, [missedMatch]);

  client.on("goal_result", saveResult);
  client.off("goal_result", saveResult);
  assert.equal(socket.events.listenerCount("goal_result"), 0);
});
