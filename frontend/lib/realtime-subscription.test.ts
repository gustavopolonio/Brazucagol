import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, mock, test } from "node:test";

import { INITIAL_REALTIME_STATE, useRealtimeStore } from "../stores/realtimeStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { startRealtimeSubscription } from "./realtime-subscription.ts";
import { createGameSocketClient, type GameSocket } from "./socket-client.ts";

const REALTIME_EVENT_NAMES = [
  "online_players_count",
  "leaderboard:hour_snapshot",
  "leaderboard:season_snapshot",
  "leaderboard:round_snapshot",
];

const FIRST_SNAPSHOT = [{ goals: 5, playerId: "player-1" }];
const SECOND_SNAPSHOT = [{ goals: 6, playerId: "player-1" }, { goals: 2, playerId: "player-2" }];

/** A socket.io-client socket without the network: `serverEvents.emit` plays the server. */
class FakeSocket {
  active = true;
  connected = false;
  io = new EventEmitter();
  serverEvents = new EventEmitter();

  connect() {}

  disconnect() {
    this.connected = false;
  }

  emit() {}

  off(eventName: string, listener: () => void) {
    this.serverEvents.off(eventName, listener);
  }

  on(eventName: string, listener: () => void) {
    this.serverEvents.on(eventName, listener);
  }

  acceptConnection() {
    this.connected = true;
    this.serverEvents.emit("connect");
  }

  loseConnection() {
    this.connected = false;
    this.serverEvents.emit("disconnect", "transport close");
  }
}

function startTestSubscription() {
  const socket = new FakeSocket();
  const client = createGameSocketClient({
    checkSession: async () => "valid",
    createSocket: () => socket as unknown as GameSocket,
    setConnection: useSocketConnectionStore.getState().setConnection,
  });
  const stop = startRealtimeSubscription(client);

  client.connect();
  socket.acceptConnection();

  return {
    client,
    getListenerCounts: () => REALTIME_EVENT_NAMES.map((eventName) => socket.serverEvents.listenerCount(eventName)),
    server: socket.serverEvents,
    socket,
    stop,
  };
}

function getLeaderboards() {
  return useRealtimeStore.getState().leaderboards;
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: 1_000 });
  useSocketConnectionStore.getState().setConnection("disconnected");
  useRealtimeStore.setState(INITIAL_REALTIME_STATE);
});

afterEach(() => mock.timers.reset());

test("saves the online players count, including zero", () => {
  const { server } = startTestSubscription();
  assert.deepEqual(useRealtimeStore.getState().onlinePlayersCount, { isCurrent: false, value: null });

  server.emit("online_players_count", { count: 0 });
  assert.deepEqual(useRealtimeStore.getState().onlinePlayersCount, { isCurrent: true, value: 0 });

  server.emit("online_players_count", { count: 12 });
  assert.deepEqual(useRealtimeStore.getState().onlinePlayersCount, { isCurrent: true, value: 12 });
});

test("saves each leaderboard in its period, with the time of the last one", () => {
  const { server } = startTestSubscription();

  server.emit("leaderboard:hour_snapshot", []);
  server.emit("leaderboard:season_snapshot", SECOND_SNAPSHOT);
  mock.timers.tick(500);
  server.emit("leaderboard:round_snapshot", FIRST_SNAPSHOT);

  assert.deepEqual(getLeaderboards(), {
    hour: { isCurrent: true, value: [] },
    round: { isCurrent: true, value: FIRST_SNAPSHOT },
    season: { isCurrent: true, value: SECOND_SNAPSHOT },
  });
  assert.equal(useRealtimeStore.getState().leaderboardsUpdatedTimestamp, 1_500);
});

test("reconnections do not duplicate the listeners", () => {
  const { getListenerCounts, server, socket } = startTestSubscription();
  let storeUpdateCount = 0;

  for (let reconnectionCount = 0; reconnectionCount < 3; reconnectionCount += 1) {
    socket.loseConnection();
    socket.acceptConnection();
  }

  assert.deepEqual(getListenerCounts(), [1, 1, 1, 1]);

  const removeStoreListener = useRealtimeStore.subscribe(() => (storeUpdateCount += 1));
  server.emit("online_players_count", { count: 3 });
  removeStoreListener();
  assert.equal(storeUpdateCount, 1);
});

test("a lost connection keeps the values as outdated until each one arrives again", () => {
  const { server, socket } = startTestSubscription();
  server.emit("online_players_count", { count: 3 });
  server.emit("leaderboard:hour_snapshot", FIRST_SNAPSHOT);

  socket.loseConnection();
  assert.deepEqual(useRealtimeStore.getState().onlinePlayersCount, { isCurrent: false, value: 3 });
  assert.deepEqual(getLeaderboards().hour, { isCurrent: false, value: FIRST_SNAPSHOT });

  socket.acceptConnection();
  assert.deepEqual(getLeaderboards().hour, { isCurrent: false, value: FIRST_SNAPSHOT });

  server.emit("leaderboard:hour_snapshot", SECOND_SNAPSHOT);
  assert.deepEqual(getLeaderboards().hour, { isCurrent: true, value: SECOND_SNAPSHOT });
  assert.deepEqual(useRealtimeStore.getState().onlinePlayersCount, { isCurrent: false, value: 3 });
});

test("a leaderboard that the server does not send has no value", () => {
  const { server } = startTestSubscription();

  // Connected in the middle of a cycle: the hour leaderboard of this one was already sent.
  server.emit("leaderboard:round_snapshot", FIRST_SNAPSHOT);
  server.emit("leaderboard:hour_snapshot", []);
  assert.deepEqual(getLeaderboards().round, { isCurrent: true, value: FIRST_SNAPSHOT });
  assert.deepEqual(getLeaderboards().season, { isCurrent: false, value: null });

  // The first complete cycle has the round, and no season.
  server.emit("leaderboard:round_snapshot", FIRST_SNAPSHOT);
  server.emit("leaderboard:hour_snapshot", []);
  assert.deepEqual(getLeaderboards().round, { isCurrent: true, value: FIRST_SNAPSHOT });
  assert.deepEqual(getLeaderboards().season, { isCurrent: true, value: null });

  // The round ended.
  server.emit("leaderboard:hour_snapshot", []);
  assert.deepEqual(getLeaderboards().round, { isCurrent: true, value: null });
});

test("a cycle cut by a lost connection says nothing about what is in progress", () => {
  const { server, socket } = startTestSubscription();
  server.emit("leaderboard:round_snapshot", FIRST_SNAPSHOT);
  server.emit("leaderboard:hour_snapshot", []);

  socket.loseConnection();
  socket.acceptConnection();
  server.emit("leaderboard:hour_snapshot", []);

  assert.deepEqual(getLeaderboards().round, { isCurrent: false, value: FIRST_SNAPSHOT });
});

test("stopping removes the listeners and the values, and it can start again", () => {
  const { client, getListenerCounts, server, stop } = startTestSubscription();
  server.emit("online_players_count", { count: 3 });

  stop();
  assert.deepEqual(getListenerCounts(), [0, 0, 0, 0]);
  assert.deepEqual(useRealtimeStore.getState(), INITIAL_REALTIME_STATE);

  client.disconnect();
  server.emit("online_players_count", { count: 4 });
  assert.deepEqual(useRealtimeStore.getState(), INITIAL_REALTIME_STATE);

  const stopAgain = startRealtimeSubscription(client);
  assert.deepEqual(getListenerCounts(), [1, 1, 1, 1]);
  stopAgain();
});
