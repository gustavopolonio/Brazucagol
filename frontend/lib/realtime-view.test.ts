import assert from "node:assert/strict";
import { test } from "node:test";

import { getLeaderboardMessage, getPlayerLabel, getRealtimeNotice } from "./realtime-view.ts";

const CONNECTED = { lastError: null, status: "connected" } as const;
const CONNECTING = { lastError: null, status: "connecting" } as const;
const RECONNECTING = { lastError: "connection_lost", status: "connecting" } as const;
const REJECTED = { lastError: "rejected_by_server", status: "rejected" } as const;

test("a current value of a connected socket has no notice", () => {
  assert.equal(getRealtimeNotice({ isCurrent: true, value: 0 }, CONNECTED), null);
});

test("every other value says why it is not current", () => {
  const notReceived = { isCurrent: false, value: null };
  const outdated = { isCurrent: false, value: 3 };

  assert.equal(getRealtimeNotice(notReceived, CONNECTING), "Conectando...");
  assert.equal(getRealtimeNotice(notReceived, CONNECTED), "Carregando...");
  assert.equal(getRealtimeNotice(outdated, RECONNECTING), "Reconectando...");
  assert.equal(getRealtimeNotice(outdated, CONNECTED), "Atualizando...");
  assert.equal(getRealtimeNotice(outdated, REJECTED), "Sem conexão.");
  assert.equal(getRealtimeNotice(outdated, { lastError: null, status: "disconnected" }), "Sem conexão.");
});

test("a leaderboard without players says why", () => {
  assert.equal(getLeaderboardMessage("hour", { isCurrent: true, value: [] }, CONNECTED), "Nenhum gol nesta hora.");
  assert.equal(getLeaderboardMessage("round", { isCurrent: true, value: null }, CONNECTED), "Nenhuma rodada em andamento.");
  assert.equal(getLeaderboardMessage("season", { isCurrent: false, value: [] }, RECONNECTING), "Reconectando...");
  assert.equal(
    getLeaderboardMessage("season", { isCurrent: true, value: [{ goals: 1, playerId: "player-1" }] }, CONNECTED),
    null,
  );
});

test("labels a player with the end of the id", () => {
  assert.equal(getPlayerLabel("0b9ff1f6-3b1e-4a4f-9d53-6a1f0c7de29b"), "Jogador 7DE29B");
});
