import type { ReactNode } from "react";

import {
  formatCount,
  formatRoundDate,
  getCalendarSummary,
  getCalendarTexts,
  getClubName,
  getCupPhases,
  getCupRulesTexts,
  hasUnpaidThirdPrize,
  type ClubNames,
} from "@/components/admin/seasons/admin-seasons-view";
import { InfoBox } from "@/components/ui/InfoBox";
import type {
  AdminSeason,
  CupPreview,
  CupRules,
  DeletionPreview,
  LeaguePreview,
  RolloverPreview,
  StartPreview,
} from "@/lib/admin-seasons-api";

function PreviewDetails({ children, summary }: Readonly<{ children: ReactNode; summary: string }>) {
  return (
    <details className="rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2">
      <summary className="cursor-pointer font-black text-[var(--homepage-panel-text-strong)]">{summary}</summary>
      <div className="mt-2 text-sm wrap-anywhere">{children}</div>
    </details>
  );
}

export function CupRulesList({ cupRules }: Readonly<{ cupRules: CupRules }>) {
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-sm font-semibold">
      {getCupRulesTexts(cupRules).map((ruleText) => (
        <li key={ruleText}>{ruleText}</li>
      ))}
    </ul>
  );
}

export function LeaguePreviewContent({
  clubNames,
  leaguePreview: { divisions },
}: Readonly<{ clubNames: ClubNames; leaguePreview: LeaguePreview }>) {
  return (
    <>
      <p>
        Os clubes foram sorteados entre as divisões. Se confirmar, a liga é criada exatamente assim. Para outro sorteio,
        volte e abra a prévia de novo.
      </p>
      {divisions.map(({ clubIds, matchesCount, name, roundsCount }) => (
        <PreviewDetails
          key={name}
          summary={`${name}: ${formatCount(clubIds.length, "clube", "clubes")}, ${formatCount(roundsCount, "rodada", "rodadas")}, ${formatCount(matchesCount, "partida", "partidas")}`}
        >
          {clubIds
            .map((clubId) => getClubName(clubNames, clubId))
            .sort((clubName, otherClubName) => clubName.localeCompare(otherClubName, "pt-BR"))
            .join(", ")}
        </PreviewDetails>
      ))}
    </>
  );
}

export function CupPreviewContent({
  clubNames,
  cupPreview,
  repeatInNextSeason,
}: Readonly<{ clubNames: ClubNames; cupPreview: CupPreview; repeatInNextSeason: boolean }>) {
  const { clubIds, name, rounds } = cupPreview;

  return (
    <>
      <p>
        <strong className="font-black text-[var(--homepage-panel-text-strong)]">{name}</strong>, com{" "}
        {formatCount(clubIds.length, "clube", "clubes")} e {formatCount(rounds.length, "fase", "fases")}. Se confirmar, o
        chaveamento é exatamente este. Para outro sorteio, volte e abra a prévia de novo.
      </p>
      <CupRulesList cupRules={{ ...cupPreview, repeatInNextSeason }} />
      {hasUnpaidThirdPrize(cupPreview) ? (
        <InfoBox>Com menos de 4 clubes não há disputa de 3º lugar, então o prêmio dele não vai ser pago.</InfoBox>
      ) : null}
      {getCupPhases(rounds, clubNames).map(({ label, matchTexts }) => (
        <PreviewDetails key={label} summary={`${label}: ${formatCount(matchTexts.length, "partida", "partidas")}`}>
          <ol className="list-decimal space-y-0.5 pl-6">
            {matchTexts.map((matchText, matchIndex) => (
              <li key={matchIndex}>{matchText}</li>
            ))}
          </ol>
        </PreviewDetails>
      ))}
    </>
  );
}

export function StartPreviewContent({
  startPreview: { endsAt, rounds, startsAt },
}: Readonly<{ startPreview: StartPreview }>) {
  return (
    <>
      <p>
        Primeira rodada: {formatRoundDate(startsAt)}.
        <br />
        Fim da temporada: {formatRoundDate(endsAt)}.
      </p>
      <ul className="list-disc space-y-0.5 pl-5">
        {getCalendarSummary(rounds).map(({ id, text }) => (
          <li key={id}>{text}</li>
        ))}
      </ul>
      <PreviewDetails summary={`Calendário completo: ${formatCount(rounds.length, "rodada", "rodadas")}`}>
        <ol className="max-h-72 list-decimal space-y-0.5 overflow-y-auto pl-8">
          {getCalendarTexts(rounds).map((roundText) => (
            <li key={roundText}>{roundText}</li>
          ))}
        </ol>
      </PreviewDetails>
      <InfoBox>
        Até a primeira rodada começar, dá para mudar a data ou cancelar o início. Depois disso, não dá mais.
      </InfoBox>
    </>
  );
}

export function RolloverPreviewContent({
  rolloverPreview: { endsAt, seasonName, startsAt },
  season: { competitions, name },
}: Readonly<{ rolloverPreview: RolloverPreview; season: AdminSeason }>) {
  const repeatedCupNames = competitions.flatMap((competition) =>
    competition.cupRules?.repeatInNextSeason ? competition.name : [],
  );

  return (
    <>
      <p>
        Vai ser criada a temporada{" "}
        <strong className="font-black text-[var(--homepage-panel-text-strong)]">{seasonName}</strong>, com a liga já
        com os acessos e rebaixamentos da temporada {name}.
      </p>
      <p>
        {repeatedCupNames.length > 0
          ? `Copas que se repetem: ${repeatedCupNames.join(", ")}.`
          : "Nenhuma copa se repete."}
      </p>
      <p>
        Primeira rodada: {formatRoundDate(startsAt)}.
        <br />
        Fim da temporada: {formatRoundDate(endsAt)}.
      </p>
      <InfoBox>Não dá para desfazer: a temporada {name} só pode virar uma vez.</InfoBox>
    </>
  );
}

export function CupRulesPreviewContent({
  changedCupRules,
  currentCupRules,
}: Readonly<{ changedCupRules: CupRules; currentCupRules: CupRules }>) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="mb-1 font-black text-[var(--homepage-panel-text-strong)]">Como está</h3>
          <CupRulesList cupRules={currentCupRules} />
        </div>
        <div>
          <h3 className="mb-1 font-black text-[var(--homepage-panel-text-strong)]">Como vai ficar</h3>
          <CupRulesList cupRules={changedCupRules} />
        </div>
      </div>
      <InfoBox>No fim da copa são pagos os prêmios que estiverem salvos. Depois do pagamento, eles não mudam mais.</InfoBox>
    </>
  );
}

export function DeletionPreviewContent({
  deletedCompetitions,
  seasonName,
}: Readonly<{
  deletedCompetitions: DeletionPreview;
  /** `null` when only a competition is deleted. */
  seasonName: string | null;
}>) {
  return (
    <>
      <p>Vai ser apagado, sem como desfazer:</p>
      <ul className="list-disc space-y-0.5 pl-5">
        {seasonName === null ? null : <li>Temporada {seasonName}</li>}
        {deletedCompetitions.map(({ name, totalMatches }) => (
          <li key={name}>
            {name}, com {formatCount(totalMatches, "partida", "partidas")}
          </li>
        ))}
      </ul>
    </>
  );
}
