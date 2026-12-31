import type { GameStatusState } from "@/stores/gameStatusStore";

export type RoundClockView = {
  /** What the clock counts, for who does not see the texts around it. */
  clockLabel: string;
  clockText: string;
  roundText: string;
  seasonText: string;
};

const UNKNOWN_CLOCK_TEXT = "--:--:--";

/** Always with hours, which can be more than 24 between two seasons. */
export function formatClock(remainingSeconds: number): string {
  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);

  return [hours, minutes, remainingSeconds % 60].map((value) => value.toString().padStart(2, "0")).join(":");
}

/**
 * `null` when there is nothing to show because of a failure. A round stays on the screen after one, because its clock
 * is still right, but only until its time is over: then nobody knows which round it is.
 */
export function toRoundClockView(
  { failure, gameStatus }: Pick<GameStatusState, "failure" | "gameStatus">,
  remainingSeconds: number,
): RoundClockView | null {
  if (failure && (!gameStatus?.round || remainingSeconds === 0)) {
    return null;
  }

  if (!gameStatus) {
    return {
      clockLabel: "Carregando a rodada",
      clockText: UNKNOWN_CLOCK_TEXT,
      roundText: "Carregando...",
      seasonText: "Carregando...",
    };
  }

  const { round, season } = gameStatus;
  const seasonText = season ? `Temporada ${season.name}` : "Sem temporada";

  if (!round) {
    return { clockLabel: "Sem rodada marcada", clockText: UNKNOWN_CLOCK_TEXT, roundText: "Sem rodada", seasonText };
  }

  const roundName = `${round.number}ª rodada`;
  const isInProgress = round.status === "in_progress";
  const lateText = isInProgress ? "encerrando" : "começando";

  return {
    clockLabel: isInProgress ? "Tempo até o fim da rodada" : "Tempo até o início da rodada",
    clockText: formatClock(remainingSeconds),
    roundText:
      remainingSeconds === 0 ? `${roundName} ${lateText}` : isInProgress ? roundName : `Próxima: ${roundName}`,
    seasonText,
  };
}
