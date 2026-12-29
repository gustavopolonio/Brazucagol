import { RoundsDayView } from "@/components/rounds/RoundsDayView";
import { RoundsMonthView } from "@/components/rounds/RoundsMonthView";
import { addMonths, startOfMonth, type RoundSchedule } from "@/components/rounds/rounds-data";
import type { ViewMode } from "@/components/rounds/rounds-view-mode";

/** What the user chose. `null` shows the current round. */
export type RoundsNavigation = {
  selectedMonth: Date | null;
  selectedRoundKey: string | null;
  viewMode: ViewMode;
};

export const initialRoundsNavigation: RoundsNavigation = {
  selectedMonth: null,
  selectedRoundKey: null,
  viewMode: "day",
};

export function RoundsCalendar({
  currentRound,
  navigation,
  onNavigationChange,
  rounds,
}: Readonly<{
  /** The round in progress or the next one. `undefined` when every round is finished. */
  currentRound?: RoundSchedule;
  navigation: RoundsNavigation;
  onNavigationChange: (navigation: RoundsNavigation) => void;
  /** At least one, in the order of their dates. */
  rounds: RoundSchedule[];
}>) {
  const { selectedRoundKey, viewMode } = navigation;
  const selectedRound =
    rounds.find((round) => round.roundKey === selectedRoundKey) ?? currentRound ?? rounds[rounds.length - 1];
  const selectedRoundIndex = rounds.indexOf(selectedRound);
  const selectedMonth = navigation.selectedMonth ?? startOfMonth(selectedRound.roundStart);

  const selectRound = (round: RoundSchedule) => {
    onNavigationChange({
      selectedMonth: startOfMonth(round.roundStart),
      selectedRoundKey: round.roundKey,
      viewMode: "day",
    });
  };

  const changeViewMode = (nextViewMode: ViewMode) => {
    onNavigationChange({ ...navigation, viewMode: nextViewMode });
  };

  return viewMode === "day" ? (
    <RoundsDayView
      currentRound={currentRound}
      nextRound={rounds[selectedRoundIndex + 1]}
      onRoundSelect={selectRound}
      onViewModeChange={changeViewMode}
      previousRound={rounds[selectedRoundIndex - 1]}
      selectedRound={selectedRound}
      viewMode={viewMode}
    />
  ) : (
    <RoundsMonthView
      currentRound={currentRound}
      onChangeMonth={(direction) => {
        onNavigationChange({ ...navigation, selectedMonth: addMonths(selectedMonth, direction) });
      }}
      onRoundSelect={selectRound}
      onSelectCurrentMonth={() => {
        const currentDate = currentRound?.isCurrentRound ? currentRound.roundStart : new Date();
        onNavigationChange({ ...navigation, selectedMonth: startOfMonth(currentDate) });
      }}
      onViewModeChange={changeViewMode}
      roundsByKey={new Map(rounds.map((round) => [round.roundKey, round]))}
      selectedMonth={selectedMonth}
      selectedRound={selectedRound}
      viewMode={viewMode}
    />
  );
}
