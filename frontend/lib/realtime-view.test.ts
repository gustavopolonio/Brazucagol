import assert from "node:assert/strict";
import { test } from "node:test";

import { getLeaderboardMessage, getPlayerLabel, getRankingEntries, getRealtimeNotice } from "./realtime-view.ts";
import type { LeaderboardEntry } from "./socket-events.ts";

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

test("a late value says that the server sent nothing, only while connected", () => {
  const late = { isCurrent: false, isLate: true, value: null };

  assert.equal(getRealtimeNotice(late, CONNECTED), "Sem dados do servidor.");
  assert.equal(getRealtimeNotice({ ...late, value: 3 }, CONNECTED), "Sem dados do servidor.");
  assert.equal(getLeaderboardMessage("round", late, CONNECTED), "Sem dados do servidor.");
  assert.equal(getRealtimeNotice(late, RECONNECTING), "Reconectando...");
});

test("a ranking shows the name, the club and the crest of each player", () => {
  const leaderboard: LeaderboardEntry[] = [
    {
      clubId: "club-1",
      clubLogoUrl: "https://crests.test/aurora.png",
      clubName: "Aurora Paulista",
      goals: 5,
      playerId: "player-1",
      playerName: "Canhotinha10",
    },
    { clubId: null, clubLogoUrl: null, clubName: null, goals: 2, playerId: "player-2", playerName: "Golaco89" },
  ];

  assert.deepEqual(getRankingEntries(leaderboard), [
    {
      clubImageUrl: "https://crests.test/aurora.png",
      clubName: "Aurora Paulista",
      playerName: "Canhotinha10",
      position: 1,
      score: 5,
    },
    { clubImageUrl: undefined, clubName: undefined, playerName: "Golaco89", position: 2, score: 2 },
  ]);
  assert.deepEqual(getRankingEntries(null), []);
});

test("a deleted player, an old snapshot and unreadable fields use the label of the player", () => {
  const playerId = "0b9ff1f6-3b1e-4a4f-9d53-6a1f0c7de29b";
  const placeholder = {
    clubImageUrl: undefined,
    clubName: undefined,
    playerName: "Jogador 7DE29B",
    position: 1,
    score: 1,
  };
  const entries: unknown[] = [
    { goals: 1, playerId },
    { clubId: null, clubLogoUrl: null, clubName: null, goals: 1, playerId, playerName: null },
    { clubId: "club-1", clubLogoUrl: " ", clubName: " ", goals: 1, playerId, playerName: "" },
    { clubId: 1, clubLogoUrl: {}, clubName: {}, goals: 1, playerId, playerName: { first: "x" } },
  ];

  for (const entry of entries) {
    assert.deepEqual(getRankingEntries([entry as LeaderboardEntry]), [placeholder]);
  }
});

test("only http and https crests are loaded", () => {
  function getCrestUrl(clubLogoUrl: string) {
    return getRankingEntries([{ clubLogoUrl, goals: 1, playerId: "player-1" }])[0].clubImageUrl;
  }

  assert.equal(getCrestUrl("http://crests.test/a b.png"), "http://crests.test/a%20b.png");

  for (const refusedUrl of ["javascript:alert(1)", "data:image/svg+xml,<svg/>", "file:///a.png", "//crests.test/a.png", "a.png"]) {
    assert.equal(getCrestUrl(refusedUrl), undefined);
  }
});
