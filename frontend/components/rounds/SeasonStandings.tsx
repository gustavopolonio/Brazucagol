"use client";

import { useState } from "react";

import { ClubLink } from "@/components/clubs/ClubLink";
import { ChoiceButtons } from "@/components/rounds/ChoiceButtons";
import { ClubCrest } from "@/components/rounds/ClubCrest";
import {
  CLUBS_MOVED_PER_DIVISION,
  toStandingsDivisions,
  type StandingRow,
  type StandingsDivision,
} from "@/components/rounds/rounds-view";
import { useServerList } from "@/components/session/useServerList";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerListContent } from "@/components/ui/ServerListContent";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { cn } from "@/lib/cn";
import { competitionsApi, type League } from "@/lib/competitions-api";

const numberColumns: {
  /** Hidden in small screens. */
  isSecondary?: boolean;
  getValue: (row: StandingRow) => number;
  label: string;
  title: string;
}[] = [
  { getValue: (row) => row.points, label: "P", title: "Pontos" },
  { getValue: (row) => row.matchesPlayed, label: "J", title: "Jogos" },
  { getValue: (row) => row.wins, isSecondary: true, label: "V", title: "Vitórias" },
  { getValue: (row) => row.draws, isSecondary: true, label: "E", title: "Empates" },
  { getValue: (row) => row.defeats, isSecondary: true, label: "D", title: "Derrotas" },
  { getValue: (row) => row.goalsFor, isSecondary: true, label: "GP", title: "Gols pró" },
  { getValue: (row) => row.goalsAgainst, isSecondary: true, label: "GC", title: "Gols contra" },
  { getValue: (row) => row.goalDifference, label: "SG", title: "Saldo de gols" },
];

const positionClassByZone = {
  none: "bg-[var(--rounds-surface-muted)] text-[var(--rounds-text-primary)]",
  promotion: "bg-[var(--rounds-highlight-end)] text-[var(--rounds-highlight-text)]",
  relegation: "bg-[#f9c4c4] text-[#7a1010]",
};

export function SeasonStandings({ league }: Readonly<{ league: League | null }>) {
  return league ? (
    <LeagueStandings league={league} />
  ) : (
    <InfoBox>Esta temporada ainda não tem liga.</InfoBox>
  );
}

function LeagueStandings({ league }: Readonly<{ league: League }>) {
  const [loadDivisions] = useState(() => async (signal: AbortSignal): Promise<StandingsDivision[]> =>
    toStandingsDivisions(await competitionsApi.getLeagueStandings(league.id, signal)),
  );
  const { list, reload } = useServerList(loadDivisions, "Não foi possível carregar a classificação.");

  return (
    <ServerListContent emptyMessage="A liga ainda não tem divisões." list={list} onReload={reload}>
      {(divisions) => <DivisionsStandings divisions={divisions} />}
    </ServerListContent>
  );
}

function DivisionsStandings({ divisions }: Readonly<{ divisions: StandingsDivision[] }>) {
  const [divisionNumber, setDivisionNumber] = useState(divisions[0].number);
  const selectedDivision = divisions.find((division) => division.number === divisionNumber) ?? divisions[0];
  const zones = new Set(selectedDivision.rows.map((row) => row.zone));

  return (
    <div className="space-y-4">
      <ChoiceButtons
        label="Divisão da liga"
        onValueChange={setDivisionNumber}
        options={divisions.map((division) => ({ label: division.name, value: division.number }))}
        value={selectedDivision.number}
      />

      <TableContainer>
        <Table>
          <TableHeader>
            <TableRow className="bg-[linear-gradient(180deg,rgba(247,247,247,0.95)_0%,rgba(238,248,208,0.75)_100%)] text-[var(--homepage-panel-text-strong)]">
              <TableHead className="px-2 tracking-normal sm:px-3" title="Posição">
                #
              </TableHead>
              <TableHead className="px-2 tracking-normal sm:px-3">Clube</TableHead>
              {numberColumns.map((column) => (
                <TableHead
                  className={cn(
                    "px-1.5 text-center tracking-normal sm:px-2",
                    column.isSecondary && "max-sm:hidden",
                  )}
                  key={column.label}
                >
                  <abbr className="no-underline" title={column.title}>
                    {column.label}
                  </abbr>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {selectedDivision.rows.map((row) => (
              <TableRow
                className="border-t border-[var(--homepage-panel-divider-soft)] text-[var(--homepage-panel-text)] even:bg-[rgba(247,247,247,0.65)]"
                key={row.clubId}
              >
                <TableCell className="px-2 py-2 sm:px-3">
                  <span
                    className={cn(
                      "inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-black",
                      positionClassByZone[row.zone ?? "none"],
                    )}
                  >
                    {row.position}
                  </span>
                </TableCell>
                <TableCell className="px-2 py-2 sm:px-3">
                  <ClubLink className="flex items-center gap-2" clubId={row.clubId}>
                    <ClubCrest
                      className="h-7 w-7 text-muted-foreground"
                      clubName={row.clubName}
                      imageUrl={row.clubImageUrl}
                    />
                    <span className="text-sm font-black text-[var(--homepage-panel-text-strong)] max-sm:text-xs">
                      {row.clubName}
                    </span>
                  </ClubLink>
                </TableCell>
                {numberColumns.map((column) => (
                  <TableCell
                    className={cn(
                      "px-1.5 py-2 text-center text-sm font-bold tabular-nums sm:px-2",
                      column.label === "P" && "font-black text-[var(--homepage-record-value)]",
                      column.isSecondary && "max-sm:hidden",
                    )}
                    key={column.label}
                  >
                    {column.getValue(row).toLocaleString("pt-BR")}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <ul className="space-y-1 text-sm font-semibold text-[var(--homepage-panel-text)]">
        {zones.has("promotion") ? (
          <li>
            <ZoneMark zone="promotion" /> Os {CLUBS_MOVED_PER_DIVISION} primeiros sobem de divisão no fim da temporada.
          </li>
        ) : null}
        {zones.has("relegation") ? (
          <li>
            <ZoneMark zone="relegation" /> Os {CLUBS_MOVED_PER_DIVISION} últimos caem de divisão no fim da temporada.
          </li>
        ) : null}
        <li>Critérios de desempate: saldo de gols e, depois, gols marcados.</li>
      </ul>
    </div>
  );
}

function ZoneMark({ zone }: Readonly<{ zone: "promotion" | "relegation" }>) {
  return <span aria-hidden="true" className={cn("mr-1 inline-block h-3 w-3 rounded-full", positionClassByZone[zone])} />;
}
