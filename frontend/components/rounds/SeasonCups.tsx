"use client";

import { useState } from "react";

import { ChoiceButtons } from "@/components/rounds/ChoiceButtons";
import { CupMatchCard } from "@/components/rounds/CupMatchCard";
import { toCupPhases, type CupPhase } from "@/components/rounds/rounds-view";
import { useServerList } from "@/components/session/useServerList";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { competitionsApi, type Cup } from "@/lib/competitions-api";

export function SeasonCups({ cups }: Readonly<{ cups: Cup[] }>) {
  const [selectedCupId, setSelectedCupId] = useState(cups[0]?.id);

  if (selectedCupId === undefined) {
    return <InfoBox>Esta temporada ainda não tem copas.</InfoBox>;
  }

  return (
    <div className="space-y-4">
      <ChoiceButtons
        label="Copa"
        onValueChange={setSelectedCupId}
        options={cups.map((cup) => ({ label: cup.name, value: cup.id }))}
        value={selectedCupId}
      />

      <CupBracket cupId={selectedCupId} key={selectedCupId} />
    </div>
  );
}

function CupBracket({ cupId }: Readonly<{ cupId: string }>) {
  const [loadPhases] = useState(() => async (signal: AbortSignal): Promise<CupPhase[]> =>
    toCupPhases(await competitionsApi.getCupRounds(cupId, signal)),
  );
  const { list, reload } = useServerList(loadPhases, "Não foi possível carregar o chaveamento da copa.");

  return (
    <ServerListContent emptyMessage="Esta copa ainda não tem jogos." list={list} onReload={reload}>
      {(phases) => <CupPhases phases={phases} />}
    </ServerListContent>
  );
}

function CupPhases({ phases }: Readonly<{ phases: CupPhase[] }>) {
  // Opens in the phase being played, in the next one, or in the final of a cup that is over.
  const [selectedSlug, setSelectedSlug] = useState(
    () => (phases.find((phase) => !phase.isFinished) ?? phases[phases.length - 1]).slug,
  );
  const selectedPhase = phases.find((phase) => phase.slug === selectedSlug) ?? phases[0];

  return (
    <>
      <ChoiceButtons
        label="Fase da copa"
        onValueChange={setSelectedSlug}
        options={phases.map((phase) => ({ label: phase.label, value: phase.slug }))}
        value={selectedPhase.slug}
      />

      <div className="grid gap-3 md:grid-cols-2">
        {selectedPhase.matchCards.map((matchCard) => (
          <CupMatchCard key={matchCard.id} matchCard={matchCard} />
        ))}
      </div>
    </>
  );
}
