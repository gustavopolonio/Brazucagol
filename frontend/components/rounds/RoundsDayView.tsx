import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { RoundMatchCard } from "@/components/rounds/RoundMatchCard";
import { RoundsControlButton } from "@/components/rounds/RoundsControlButton";
import { RoundsSecondaryButton } from "@/components/rounds/RoundsSecondaryButton";
import { RoundsViewModeToggle } from "@/components/rounds/RoundsViewModeToggle";
import type { RoundMatch, RoundSchedule } from "@/components/rounds/rounds-data";
import type { ViewMode } from "@/components/rounds/rounds-view-mode";
import { SelectedRoundSummary } from "@/components/rounds/SelectedRoundSummary";

const MATCHES_PER_PAGE = 10;

export function RoundsDayView({
  currentRound,
  nextRound,
  onRoundSelect,
  onViewModeChange,
  previousRound,
  selectedRound,
  viewMode,
}: Readonly<{
  currentRound?: RoundSchedule;
  nextRound?: RoundSchedule;
  onRoundSelect: (round: RoundSchedule) => void;
  onViewModeChange: (viewMode: ViewMode) => void;
  previousRound?: RoundSchedule;
  selectedRound: RoundSchedule;
  viewMode: ViewMode;
}>) {
  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-5 rounded-[28px] border border-[var(--rounds-divider)] bg-[linear-gradient(180deg,var(--rounds-surface-strong)_0%,var(--rounds-surface-soft)_100%)] px-4 py-4 text-[var(--rounds-text-primary)] shadow-[0_16px_32px_var(--rounds-shell-shadow)] md:px-5">
        <div className="flex flex-wrap justify-between gap-3">
          <div className="flex items-center gap-1">
            <RoundsControlButton
              icon={<ChevronLeft className="h-4 w-4" />}
              label="Rodada anterior"
              onClick={previousRound && (() => onRoundSelect(previousRound))}
            />
            {currentRound ? (
              <RoundsSecondaryButton
                active={selectedRound.roundKey === currentRound.roundKey}
                onClick={() => onRoundSelect(currentRound)}
              >
                {currentRound.isCurrentRound ? "Rodada atual" : "Próxima a começar"}
              </RoundsSecondaryButton>
            ) : null}
            <RoundsControlButton
              icon={<ChevronRight className="h-4 w-4" />}
              iconPosition="end"
              label="Próxima rodada"
              onClick={nextRound && (() => onRoundSelect(nextRound))}
            />
          </div>

          <RoundsViewModeToggle onViewModeChange={onViewModeChange} viewMode={viewMode} />
        </div>

        <SelectedRoundSummary
          selectedCompetition={selectedRound.activeCompetitions[0]}
          selectedRound={selectedRound}
        />
      </div>

      <RoundMatches key={selectedRound.roundKey} matches={selectedRound.matches} />
    </section>
  );
}

function RoundMatches({ matches }: Readonly<{ matches: RoundMatch[] }>) {
  const [visibleMatchesCount, setVisibleMatchesCount] = useState(MATCHES_PER_PAGE);

  return (
    <>
      {matches.slice(0, visibleMatchesCount).map((match) => (
        <RoundMatchCard key={match.id} match={match} />
      ))}

      {visibleMatchesCount < matches.length ? (
        <div className="flex justify-center">
          <RoundsSecondaryButton
            onClick={() => setVisibleMatchesCount((currentCount) => currentCount + MATCHES_PER_PAGE)}
          >
            Mostrar mais jogos ({matches.length - visibleMatchesCount})
          </RoundsSecondaryButton>
        </div>
      ) : null}
    </>
  );
}
