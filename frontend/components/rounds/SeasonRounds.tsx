"use client";

import { useState } from "react";

import { ChoiceButtons } from "@/components/rounds/ChoiceButtons";
import { initialRoundsNavigation, RoundsCalendar, type RoundsNavigation } from "@/components/rounds/RoundsCalendar";
import type { RoundSchedule } from "@/components/rounds/rounds-data";
import { findCurrentRound, toRoundSchedules } from "@/components/rounds/rounds-view";
import { useServerList } from "@/components/session/useServerList";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { competitionsApi, type Cup, type CurrentRound, type League } from "@/lib/competitions-api";

type SeasonRoundsProps = {
  cups: Cup[];
  currentRound: CurrentRound | null;
  league: League | null;
};

/** The calendar has the matches of one division of the league at a time: each one has 380. */
export function SeasonRounds({ cups, currentRound, league }: Readonly<SeasonRoundsProps>) {
  const divisions = league?.divisions ?? [];
  const [divisionNumber, setDivisionNumber] = useState(divisions[0]?.number ?? 1);
  const [navigation, setNavigation] = useState(initialRoundsNavigation);

  return (
    <div className="space-y-4">
      <ChoiceButtons
        label="Divisão da liga"
        onValueChange={setDivisionNumber}
        options={divisions.map((division) => ({ label: division.name, value: division.number }))}
        value={divisionNumber}
      />

      <DivisionRounds
        cups={cups}
        currentRound={currentRound}
        divisionNumber={divisionNumber}
        key={divisionNumber}
        league={league}
        navigation={navigation}
        onNavigationChange={setNavigation}
      />
    </div>
  );
}

function DivisionRounds({
  cups,
  currentRound,
  divisionNumber,
  league,
  navigation,
  onNavigationChange,
}: Readonly<
  SeasonRoundsProps & {
    divisionNumber: number;
    navigation: RoundsNavigation;
    onNavigationChange: (navigation: RoundsNavigation) => void;
  }
>) {
  const [loadRounds] = useState(() => async (signal: AbortSignal): Promise<RoundSchedule[]> => {
    const [matches, ...cupRounds] = await Promise.all([
      league ? competitionsApi.getLeagueMatches(league.id, divisionNumber, signal) : [],
      ...cups.map((cup) => competitionsApi.getCupRounds(cup.id, signal)),
    ]);
    const divisionName = league?.divisions.find((division) => division.number === divisionNumber)?.name;

    return toRoundSchedules({
      cupBrackets: cups.map((cup, cupIndex) => ({ cup, rounds: cupRounds[cupIndex] })),
      currentRound,
      leagueDivision: league && { divisionName: divisionName ?? "", id: league.id, matches, name: league.name },
    });
  });
  const { list, reload } = useServerList(loadRounds, "Não foi possível carregar as rodadas.");

  return (
    <ServerListContent
      emptyMessage="As datas das rodadas desta temporada ainda não foram definidas."
      list={list}
      onReload={reload}
    >
      {(rounds) => (
        <RoundsCalendar
          currentRound={findCurrentRound(rounds)}
          navigation={navigation}
          onNavigationChange={onNavigationChange}
          rounds={rounds}
        />
      )}
    </ServerListContent>
  );
}
