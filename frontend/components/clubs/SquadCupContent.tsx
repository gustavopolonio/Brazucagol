"use client";

import { Fragment, useState, type ReactNode } from "react";

import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { useSquadCups } from "@/components/clubs/useClub";
import { ChoiceButtons } from "@/components/rounds/ChoiceButtons";
import { ServerListContent } from "@/components/ui/ServerListContent";
import type { Cup } from "@/lib/competitions-api";

type SquadCupChildren = (cup: Cup) => ReactNode;

/** What the club does in each cup with squads of the current season. The player chooses the cup when there are more. */
export function SquadCupContent({
  children,
  loadSeasonCompetitions,
}: Readonly<{ children: SquadCupChildren; loadSeasonCompetitions: LoadSeasonCompetitions }>) {
  const { list, reload } = useSquadCups(loadSeasonCompetitions);

  return (
    <ServerListContent
      emptyMessage="A temporada atual ainda não tem uma copa com escalação."
      list={list}
      onReload={reload}
    >
      {(squadCups) => <ChosenSquadCup squadCups={squadCups}>{children}</ChosenSquadCup>}
    </ServerListContent>
  );
}

function ChosenSquadCup({ children, squadCups }: Readonly<{ children: SquadCupChildren; squadCups: Cup[] }>) {
  const [chosenCupId, setChosenCupId] = useState(squadCups[0].id);
  const chosenCup = squadCups.find((cup) => cup.id === chosenCupId) ?? squadCups[0];

  return (
    <div className="space-y-4">
      <ChoiceButtons
        label="Copa"
        onValueChange={setChosenCupId}
        options={squadCups.map((cup) => ({ label: cup.name, value: cup.id }))}
        value={chosenCup.id}
      />

      <Fragment key={chosenCup.id}>{children(chosenCup)}</Fragment>
    </div>
  );
}
