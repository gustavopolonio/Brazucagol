"use client";

import { Search } from "lucide-react";
import { useId, useState } from "react";

import { ClubColors } from "@/components/create-player/ClubColors";
import { ClubDetailsBox } from "@/components/create-player/ClubDetailsBox";
import { filterClubs, getClubRegions, type ClubChoice } from "@/components/create-player/create-player-view";
import { StepButtons } from "@/components/create-player/StepButtons";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { InfoBox } from "@/components/ui/InfoBox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ServerListContent } from "@/components/ui/ServerListContent";
import type { ServerList } from "@/lib/server-list";

const EVERY_REGION = "";

export function ClubStep({
  clubList,
  onBack,
  onContinue,
  onReload,
  onSelectClub,
  selectedClub,
}: Readonly<{
  clubList: ServerList<ClubChoice>;
  onBack: () => void;
  onContinue: () => void;
  onReload: () => void;
  onSelectClub: (club: ClubChoice) => void;
  selectedClub: ClubChoice | null;
}>) {
  return (
    <div className="space-y-5">
      <ServerListContent emptyMessage="Nenhum clube disponível." list={clubList} onReload={onReload}>
        {(clubs) => <ClubPicker clubs={clubs} onSelectClub={onSelectClub} selectedClub={selectedClub} />}
      </ServerListContent>
      {selectedClub ? <ClubDetailsBox club={selectedClub} key={selectedClub.id} /> : null}
      <StepButtons isContinueDisabled={!selectedClub} onBack={onBack} onContinue={onContinue} />
    </div>
  );
}

function ClubPicker({
  clubs,
  onSelectClub,
  selectedClub,
}: Readonly<{
  clubs: ClubChoice[];
  onSelectClub: (club: ClubChoice) => void;
  selectedClub: ClubChoice | null;
}>) {
  const [region, setRegion] = useState(EVERY_REGION);
  const [search, setSearch] = useState("");
  const radioGroupName = useId();
  const shownClubs = filterClubs(clubs, { region, search });
  const regions = getClubRegions(clubs);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <label className="flex h-[50px] items-center gap-2 rounded-[16px] border border-[var(--homepage-account-item-border)] bg-white px-4 focus-within:border-[var(--ring)] focus-within:ring-2 focus-within:ring-[rgba(78,182,255,0.22)]">
          <Search aria-hidden className="h-4 w-4 shrink-0 text-[var(--homepage-panel-text-muted)]" strokeWidth={3} />
          <span className="sr-only">Procurar clube por nome</span>
          <Input
            autoComplete="off"
            className="w-full min-w-0 bg-transparent text-base font-black text-[var(--homepage-panel-text-strong)] outline-none"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Procurar clube"
            type="search"
            value={search}
          />
        </label>
        {regions.length > 1 ? (
          <Select
            aria-label="Filtrar por estado"
            onValueChange={setRegion}
            options={[
              { label: "Todos os estados", value: EVERY_REGION },
              ...regions.map((regionName) => ({ label: regionName, value: regionName })),
            ]}
            value={region}
          />
        ) : null}
      </div>

      <p className="sr-only" role="status">
        {shownClubs.length === 1 ? "1 clube encontrado" : `${shownClubs.length} clubes encontrados`}
      </p>

      {shownClubs.length > 0 ? (
        <fieldset className="grid max-h-[45vh] gap-2 overflow-y-auto p-1 sm:grid-cols-2">
          <legend className="sr-only">Clubes</legend>
          {shownClubs.map((club) => (
            <label
              className="relative flex cursor-pointer items-center gap-3 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white p-2.5 transition hover:border-[var(--homepage-highlight-border)] has-checked:border-[var(--homepage-highlight-border)] has-checked:ring-2 has-checked:ring-[rgba(132,212,0,0.42)] has-focus-visible:outline-2 has-focus-visible:outline-[var(--ring)]"
              key={club.id}
            >
              <input
                checked={club.id === selectedClub?.id}
                className="sr-only"
                name={radioGroupName}
                onChange={() => onSelectClub(club)}
                type="radio"
                value={club.id}
              />
              <ClubCrest {...club} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-black text-[var(--homepage-panel-text-strong)]">{club.name}</span>
                <span className="block text-xs font-bold text-[var(--homepage-panel-text-muted)]">
                  {[club.region, club.divisionName].filter(Boolean).join(" · ")}
                </span>
              </span>
              <ClubColors colors={club.colors} />
            </label>
          ))}
        </fieldset>
      ) : (
        <InfoBox>Nenhum clube encontrado com esta busca.</InfoBox>
      )}
    </div>
  );
}
