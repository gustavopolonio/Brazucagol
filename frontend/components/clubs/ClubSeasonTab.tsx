"use client";

import type { ClubResult, ClubStanding, ClubSummary } from "@/components/clubs/club-view";
import { ClubLink } from "@/components/clubs/ClubLink";
import { ClubSection } from "@/components/clubs/ClubSection";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { useClubSeason } from "@/components/clubs/useClub";
import { ClubCrest } from "@/components/rounds/ClubCrest";
import { formatDateAndTime } from "@/components/rounds/rounds-formatters";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { cn } from "@/lib/cn";

const outcomeDetails = {
  defeat: { className: "bg-[#f9c4c4] text-[#7a1010]", label: "Derrota" },
  draw: { className: "bg-[var(--rounds-surface-muted)] text-[var(--rounds-text-primary)]", label: "Empate" },
  live: { className: "bg-[#0f5132] text-white", label: "Ao vivo" },
  win: { className: "bg-[var(--rounds-highlight-end)] text-[var(--rounds-highlight-text)]", label: "Vitória" },
};

/** Where the club is in the league, and its latest results in every competition of the current season. */
export function ClubSeasonTab({
  club,
  loadSeasonCompetitions,
}: Readonly<{ club: ClubSummary; loadSeasonCompetitions: LoadSeasonCompetitions }>) {
  const { list, reload } = useClubSeason(club, loadSeasonCompetitions);

  return (
    <ServerListContent emptyMessage="Nenhuma temporada foi criada ainda." list={list} onReload={reload}>
      {([{ results, seasonName, standing }]) => (
        <div className="space-y-4">
          {standing ? (
            <ClubSection title={`Liga ${seasonName}`}>
              <StandingSummary standing={standing} />
            </ClubSection>
          ) : null}

          <ClubSection title="Últimos resultados">
            {results.length > 0 ? (
              <ul className="space-y-3">
                {results.map((result) => (
                  <ResultItem key={result.id} result={result} />
                ))}
              </ul>
            ) : (
              <InfoBox>Este clube ainda não jogou na temporada {seasonName}.</InfoBox>
            )}
          </ClubSection>
        </div>
      )}
    </ServerListContent>
  );
}

function StandingSummary({ standing }: Readonly<{ standing: ClubStanding }>) {
  const { defeats, divisionName, draws, points, position, wins } = standing;

  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-3">
      {[
        { label: divisionName, value: `${position}º lugar` },
        { label: "Pontos", value: points },
        { label: "Vitórias", value: wins },
        { label: "Empates", value: draws },
        { label: "Derrotas", value: defeats },
      ].map(({ label, value }) => (
        <div key={label}>
          <dt className="text-xs font-black uppercase tracking-[0.12em] text-[var(--homepage-panel-text-muted)]">
            {label}
          </dt>
          <dd className="text-xl font-black text-[var(--homepage-record-value)]">{value.toLocaleString("pt-BR")}</dd>
        </div>
      ))}
    </dl>
  );
}

function ResultItem({ result }: Readonly<{ result: ClubResult }>) {
  const {
    competitionName,
    date,
    goalsAgainst,
    goalsFor,
    isAtHome,
    isDecidedByCoinFlip,
    opponent,
    outcome,
    stageLabel,
  } = result;
  const { className, label } = outcomeDetails[outcome ?? "live"];

  return (
    <li className="rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3">
      <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">
        {competitionName} · {stageLabel} · {formatDateAndTime(date)}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={cn("w-20 shrink-0 rounded-full px-2 py-1 text-center text-xs font-black", className)}>
          {label}
        </span>
        <span className="text-lg font-black tabular-nums text-[var(--homepage-panel-text-strong)]">
          {goalsFor.toLocaleString("pt-BR")} x {goalsAgainst.toLocaleString("pt-BR")}
        </span>
        <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-[var(--homepage-panel-text)]">
          {isAtHome ? "em casa contra" : "fora contra"}
          <ClubLink
            className="flex min-w-0 items-center gap-2 font-black text-[var(--homepage-panel-text-strong)]"
            clubId={opponent.id}
          >
            <ClubCrest className="h-7 w-7 text-muted-foreground" clubName={opponent.name} imageUrl={opponent.imageUrl} />
            <span className="min-w-0 wrap-anywhere">{opponent.name}</span>
          </ClubLink>
        </span>
      </div>
      {isDecidedByCoinFlip ? (
        <p className="mt-2 text-xs font-bold text-[var(--homepage-panel-text-muted)]">
          Empate decidido no cara ou coroa.
        </p>
      ) : null}
    </li>
  );
}
