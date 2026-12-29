import type { LeaderboardPeriod, RealtimeValue } from "../stores/realtimeStore.ts";
import type { SocketConnectionError, SocketConnectionStatus } from "../stores/socketConnectionStore.ts";
import type { LeaderboardSnapshot } from "./socket-events.ts";

type SocketConnection = {
  lastError: SocketConnectionError | null;
  status: SocketConnectionStatus;
};

/** The server sends the round and season leaderboards only while a match is in progress. */
const NOT_SENT_TEXTS: Record<LeaderboardPeriod, string> = {
  hour: "Ranking indisponível.",
  round: "Nenhuma rodada em andamento.",
  season: "Disponível durante as rodadas.",
};

const NO_GOALS_TEXTS: Record<LeaderboardPeriod, string> = {
  hour: "Nenhum gol nesta hora.",
  round: "Nenhum gol nesta rodada.",
  season: "Nenhum gol nesta temporada.",
};

/** Why the value on the screen is not the current one. `null` when it is. */
export function getRealtimeNotice(
  { isCurrent, value }: RealtimeValue<unknown>,
  { lastError, status }: SocketConnection,
): string | null {
  switch (status) {
  case "connected":
    if (isCurrent) {
      return null;
    }

    return value === null ? "Carregando..." : "Atualizando...";

  case "connecting":
    return lastError ? "Reconectando..." : "Conectando...";

  case "rejected":
  case "disconnected":
    return "Sem conexão.";
  }
}

export function getLeaderboardMessage(
  period: LeaderboardPeriod,
  leaderboard: RealtimeValue<LeaderboardSnapshot>,
  connection: SocketConnection,
): string | null {
  const notice = getRealtimeNotice(leaderboard, connection);

  if (notice) {
    return notice;
  }

  if (!leaderboard.value) {
    return NOT_SENT_TEXTS[period];
  }

  return leaderboard.value.length === 0 ? NO_GOALS_TEXTS[period] : null;
}

/** The server sends only the id of the player, so this only tells one player from another. */
export function getPlayerLabel(playerId: string): string {
  return `Jogador ${playerId.slice(-6).toUpperCase()}`;
}
