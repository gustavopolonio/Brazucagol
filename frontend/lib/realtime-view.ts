import type { RankingEntry } from "../components/homepage/homepage-types.ts";
import type { LeaderboardPeriod, RealtimeValue } from "../stores/realtimeStore.ts";
import type { SocketConnectionError, SocketConnectionStatus } from "../stores/socketConnectionStore.ts";
import type { LeaderboardSnapshot } from "./socket-events.ts";

type SocketConnection = {
  lastError: SocketConnectionError | null;
  status: SocketConnectionStatus;
};

/**
 * The server sends the round and season leaderboards only while a match is in progress. When it does not send
 * the season one, nothing tells a pause between rounds from no season at all.
 */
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
  { isCurrent, isLate, value }: RealtimeValue<unknown>,
  { lastError, status }: SocketConnection,
): string | null {
  switch (status) {
  case "connected":
    if (isCurrent) {
      return null;
    }

    if (isLate) {
      return "Sem dados do servidor.";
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

/** For a player without a name (deleted, or in an old snapshot): only tells one player from another. */
export function getPlayerLabel(playerId: string): string {
  return `Jogador ${playerId.slice(-6).toUpperCase()}`;
}

function getText(value: unknown): string | undefined {
  return (typeof value === "string" && value.trim()) || undefined;
}

/** Only absolute http(s) addresses: anything else that the server sends is not an image to load. */
function getImageUrl(value: unknown): string | undefined {
  try {
    const { href, protocol } = new URL(String(value));

    return ["http:", "https:"].includes(protocol) ? href : undefined;
  } catch {
    return undefined;
  }
}

/** The text fields can be missing, so each one has its own fallback, here or in the card. */
export function getRankingEntries(leaderboard: LeaderboardSnapshot | null): RankingEntry[] {
  return (leaderboard ?? []).map(({ clubLogoUrl, clubName, goals, playerId, playerName }, index) => ({
    clubImageUrl: getImageUrl(clubLogoUrl),
    clubName: getText(clubName),
    playerName: getText(playerName) ?? getPlayerLabel(playerId),
    position: index + 1,
    score: goals,
  }));
}
