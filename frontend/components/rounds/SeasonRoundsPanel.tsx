"use client";

import { useState } from "react";

import { SeasonCups } from "@/components/rounds/SeasonCups";
import { SeasonRounds } from "@/components/rounds/SeasonRounds";
import { SeasonStandings } from "@/components/rounds/SeasonStandings";
import { getSeasonNotice } from "@/components/rounds/rounds-view";
import { useServerList } from "@/components/session/useServerList";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { Tabs } from "@/components/ui/Tabs";
import { competitionsApi, type CurrentRound, type Season, type SeasonCompetitions } from "@/lib/competitions-api";

type SeasonChoice = { initialSeason: Season; seasons: Season[] };

type SeasonDetails = { competitions: SeasonCompetitions; currentRound: CurrentRound | null };

/** One item, or none while no season was created. */
async function loadSeasonChoice(signal: AbortSignal): Promise<SeasonChoice[]> {
  const [seasons, currentSeason] = await Promise.all([
    competitionsApi.getSeasons(signal),
    competitionsApi.getCurrentSeason(signal),
  ]);

  if (seasons.length === 0) {
    return [];
  }

  return [{ initialSeason: seasons.find((season) => season.id === currentSeason?.id) ?? seasons[0], seasons }];
}

/** The rounds, the standings and the cups of a season, with the data of the API. */
export function SeasonRoundsPanel() {
  const { list, reload } = useServerList(loadSeasonChoice, "Não foi possível carregar as temporadas.");

  return (
    <ServerListContent emptyMessage="Nenhuma temporada foi criada ainda." list={list} onReload={reload}>
      {([seasonChoice]) => <SeasonSelection {...seasonChoice} />}
    </ServerListContent>
  );
}

function SeasonSelection({ initialSeason, seasons }: Readonly<SeasonChoice>) {
  const [selectedSeason, setSelectedSeason] = useState(initialSeason);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-black text-[var(--homepage-panel-text-strong)]">Temporada {selectedSeason.name}</h2>
        {seasons.length > 1 ? (
          <div className="ml-auto w-48">
            <Select
              aria-label="Escolher temporada"
              onValueChange={(seasonId) => {
                setSelectedSeason(seasons.find((season) => season.id === seasonId) ?? selectedSeason);
              }}
              options={seasons.map((season) => ({ label: season.name, value: season.id }))}
              value={selectedSeason.id}
            />
          </div>
        ) : null}
      </div>

      <SeasonContent key={selectedSeason.id} season={selectedSeason} />
    </>
  );
}

function SeasonContent({ season }: Readonly<{ season: Season }>) {
  const [currentDate] = useState(() => new Date());
  const [loadSeasonDetails] = useState(() => async (signal: AbortSignal): Promise<SeasonDetails[]> => {
    const [competitions, currentRound] = await Promise.all([
      competitionsApi.getSeasonCompetitions(season.id, signal),
      competitionsApi.getCurrentRound(signal),
    ]);

    return [{ competitions, currentRound }];
  });
  const { list, reload } = useServerList(loadSeasonDetails, "Não foi possível carregar a temporada.");

  return (
    <ServerListContent emptyMessage="" list={list} onReload={reload}>
      {([{ competitions, currentRound }]) => {
        // The backend creates one league in each season.
        const league = competitions.leagues[0] ?? null;

        return (
          <div className="space-y-5">
            <InfoBox>{getSeasonNotice(season, currentRound, currentDate)}</InfoBox>

            <Tabs
              defaultValue="rounds"
              tabs={[
                {
                  content: <SeasonRounds cups={competitions.cups} currentRound={currentRound} league={league} />,
                  label: "Rodadas",
                  value: "rounds",
                },
                {
                  content: <SeasonStandings league={league} />,
                  label: "Classificação",
                  value: "standings",
                },
                { content: <SeasonCups cups={competitions.cups} />, label: "Copas", value: "cups" },
              ]}
            />
          </div>
        );
      }}
    </ServerListContent>
  );
}
