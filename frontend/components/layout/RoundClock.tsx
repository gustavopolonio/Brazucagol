"use client";

import { ScoreboardTimer } from "@/components/layout/ScoreboardTimer";
import { toRoundClockView } from "@/components/layout/round-clock-view";
import { useRemainingSeconds } from "@/components/layout/useRemainingSeconds";
import { Button } from "@/components/ui/Button";
import { getGameStatusClient } from "@/lib/game-status";
import { useGameStatusStore } from "@/stores/gameStatusStore";

/** The season, the round and the time until it ends or starts, with the data of the server. */
export function RoundClock() {
  const { failure, gameStatus, roundDeadline } = useGameStatusStore();
  const remainingSeconds = useRemainingSeconds(roundDeadline);
  const roundClockView = toRoundClockView({ failure, gameStatus }, remainingSeconds);

  if (!roundClockView) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3 text-[12px] font-black" role="alert">
        <p>{failure?.message}</p>
        <Button
          onClick={() => getGameStatusClient()?.reload()}
          radius="full"
          size="compact"
          variant="primary"
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  const { clockLabel, clockText, roundText, seasonText } = roundClockView;

  return (
    <div className="grid gap-2 text-center sm:grid-cols-[1fr_auto_1fr] sm:items-center">
      <p className="text-[12px] font-black uppercase tracking-[0.12em]">{seasonText}</p>
      <div aria-label={clockLabel} role="timer" title={clockLabel}>
        <ScoreboardTimer countdown={clockText} />
      </div>
      <p className="text-[12px] font-black uppercase tracking-[0.12em]">{roundText}</p>
    </div>
  );
}
