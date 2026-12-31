import assert from "node:assert/strict";
import { test } from "node:test";

import type { GameStatus } from "../../lib/game-status-api.ts";
import { formatClock, toRoundClockView } from "./round-clock-view.ts";

const GAME_STATUS: GameStatus = {
  round: {
    endsAt: "2026-12-31T22:00:00.000Z",
    number: 19,
    startsAt: "2026-12-30T22:00:00.000Z",
    status: "in_progress",
  },
  season: { id: "season-id", name: "2026/2027" },
  serverTime: "2026-12-31T12:00:00.000Z",
};
const PENDING_ROUND = { ...GAME_STATUS, round: { ...GAME_STATUS.round!, status: "pending" as const } };
const FAILURE = { isSessionRefused: false, message: "Não foi possível falar com o servidor." };

test("the clock always has hours, minutes and seconds", () => {
  assert.equal(formatClock(0), "00:00:00");
  assert.equal(formatClock(3_661), "01:01:01");
  assert.equal(formatClock(86_400), "24:00:00");
  assert.equal(formatClock(864_059), "240:00:59");
});

test("tells the season, the round and what the clock counts", () => {
  assert.deepEqual(toRoundClockView({ failure: null, gameStatus: GAME_STATUS }, 36_000), {
    clockLabel: "Tempo até o fim da rodada",
    clockText: "10:00:00",
    roundText: "19ª rodada",
    seasonText: "Temporada 2026/2027",
  });
  assert.deepEqual(toRoundClockView({ failure: null, gameStatus: PENDING_ROUND }, 60), {
    clockLabel: "Tempo até o início da rodada",
    clockText: "00:01:00",
    roundText: "Próxima: 19ª rodada",
    seasonText: "Temporada 2026/2027",
  });
});

test("a round whose time is over waits for the server", () => {
  assert.equal(toRoundClockView({ failure: null, gameStatus: GAME_STATUS }, 0)?.roundText, "19ª rodada encerrando");
  assert.equal(toRoundClockView({ failure: null, gameStatus: PENDING_ROUND }, 0)?.roundText, "19ª rodada começando");
});

test("there may be nothing to count", () => {
  const withoutRound = toRoundClockView({ failure: null, gameStatus: { ...GAME_STATUS, round: null } }, 0);
  assert.deepEqual(
    [withoutRound?.seasonText, withoutRound?.clockText, withoutRound?.roundText],
    ["Temporada 2026/2027", "--:--:--", "Sem rodada"],
  );

  const withoutSeason = { ...GAME_STATUS, round: null, season: null };
  assert.equal(toRoundClockView({ failure: null, gameStatus: withoutSeason }, 0)?.seasonText, "Sem temporada");
  assert.equal(toRoundClockView({ failure: null, gameStatus: null }, 0)?.roundText, "Carregando...");
});

test("after a failure only a round that is not over stays", () => {
  assert.equal(toRoundClockView({ failure: FAILURE, gameStatus: GAME_STATUS }, 60)?.roundText, "19ª rodada");
  assert.equal(toRoundClockView({ failure: FAILURE, gameStatus: GAME_STATUS }, 0), null);
  assert.equal(toRoundClockView({ failure: FAILURE, gameStatus: { ...GAME_STATUS, round: null } }, 0), null);
  assert.equal(toRoundClockView({ failure: FAILURE, gameStatus: null }, 0), null);
});
