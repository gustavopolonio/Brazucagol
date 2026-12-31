import type { ReactNode } from "react";
import { ArrowDown, ArrowRightLeft, ArrowUp, Medal, Shield, Trophy } from "lucide-react";

import { ClubLink } from "@/components/clubs/ClubLink";
import { ClubBadge } from "@/components/layout/ClubBadge";
import type { PlayerHonors, ProfileClubSummary } from "@/components/profile/profileTypes";
import {
  formatPlacementLabel,
  numberFormatter,
  renderPlacementIcon,
} from "@/components/profile/profileUtils";
import { RemoteImage } from "@/components/ui/RemoteImage";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";

export function ProfileHonorsSection({
  honors,
}: Readonly<{
  honors: PlayerHonors;
}>) {
  const seasonTopFinishes = honors.individualSeasonTopFinishes;
  const rankingHistoryTables = [
    {
      title: "Top Hora",
      entries: honors.rankingHistory.topHora,
      totalTopAppearances: honors.rankingHistory.topHora.reduce(
        (totalTopAppearances, rankingHistoryEntry) =>
          totalTopAppearances + rankingHistoryEntry.totalTimes,
        0,
      ),
    },
    {
      title: "Top Rodada",
      entries: honors.rankingHistory.topRodada,
      totalTopAppearances: honors.rankingHistory.topRodada.reduce(
        (totalTopAppearances, rankingHistoryEntry) =>
          totalTopAppearances + rankingHistoryEntry.totalTimes,
        0,
      ),
    },
    {
      title: "Top Temporada",
      entries: honors.rankingHistory.topTemporada,
      totalTopAppearances: honors.rankingHistory.topTemporada.reduce(
        (totalTopAppearances, rankingHistoryEntry) =>
          totalTopAppearances + rankingHistoryEntry.totalTimes,
        0,
      ),
    },
  ];

  return (
    <section className="mt-6 space-y-4 rounded-[18px] border border-(--homepage-panel-divider) bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)]">
      <div className="flex items-center justify-center gap-3 text-(--homepage-panel-text)">
        <Trophy className="h-5 w-5 text-[var(--homepage-highlight-label)]" strokeWidth={2.4} />
        <p className="text-[14px] font-black uppercase tracking-[0.16em] text-(--homepage-record-label)">
          Sala de troféus
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-[18px] border border-(--homepage-panel-divider-soft) bg-white/85 p-4">
          <div className="flex items-center gap-2">
            <Medal className="h-5 w-5 text-[var(--homepage-highlight-label)]" strokeWidth={2.4} />
            <p className="text-[12px] font-black uppercase tracking-[0.16em] text-(--homepage-record-label)">
                Individual
            </p>
          </div>

          {seasonTopFinishes.length > 0 ? (
            <div className="space-y-2">
              {seasonTopFinishes.map((seasonTopFinish) => (
                <div
                  className="flex items-center justify-between rounded-2xl border border-(--homepage-panel-divider-soft) bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(238,248,208,0.7)_100%)] px-3 py-2"
                  key={`${seasonTopFinish.seasonLabel}-${seasonTopFinish.placement}`}
                >
                  <span className="text-[13px] font-black uppercase tracking-[0.08em] text-(--homepage-panel-text)">
                    Top {seasonTopFinish.placement}
                  </span>
                  <span className="text-[13px] font-black uppercase tracking-[0.08em] text-(--homepage-highlight-label)">
                    {seasonTopFinish.seasonLabel}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm font-semibold text-(--homepage-panel-text-soft)">
              Ainda sem presença no top 10 das temporadas.
            </p>
          )}
        </div>

        <div className="space-y-3 rounded-[18px] border border-(--homepage-panel-divider-soft) bg-white/85 p-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-[var(--homepage-highlight-label)]" strokeWidth={2.4} />
            <p className="text-[12px] font-black uppercase tracking-[0.16em] text-(--homepage-record-label)">
                Coletivo
            </p>
          </div>

          {honors.clubTitles.length > 0 ? (
            <div className="space-y-2">
              {honors.clubTitles.map(({ color, competitionName, titlesCount }) => (
                <div
                  className="flex items-center justify-between rounded-2xl border border-(--homepage-panel-divider-soft) bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(238,248,208,0.7)_100%)] px-3 py-2"
                  key={`${color}-${competitionName}`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Trophy className="h-4 w-4 shrink-0" color={color} strokeWidth={2.4} />
                    <span className="text-[13px] font-black uppercase tracking-[0.08em] wrap-anywhere text-(--homepage-panel-text)">
                      {competitionName}
                    </span>
                  </div>
                  <span className="text-[16px] font-black uppercase tracking-[0.03em] text-(--homepage-record-value)">
                    {numberFormatter.format(titlesCount)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm font-semibold text-(--homepage-panel-text-soft)">
              Ainda sem títulos com um clube.
            </p>
          )}
        </div>
      </div>

      <div className="mt-10 flex items-center justify-center gap-3 text-(--homepage-panel-text)">
        <Trophy className="h-5 w-5 text-[var(--homepage-highlight-label)]" strokeWidth={2.4} />
        <p className="text-[14px] font-black uppercase tracking-[0.16em] text-(--homepage-record-label)">
          Histórico de artilharias
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {rankingHistoryTables.map((rankingHistoryTable) => (
          <article
            className="overflow-hidden rounded-[24px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(247,247,247,0.96)_100%)] shadow-[0_18px_36px_rgba(73,54,20,0.09)]"
            key={rankingHistoryTable.title}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--homepage-panel-divider)] bg-[linear-gradient(135deg,rgba(132,212,0,0.16)_0%,rgba(255,214,102,0.18)_100%)] px-5 py-4 pr-2">
              <h3 className="text-xl font-black text-[var(--homepage-panel-text-strong)]">
                {rankingHistoryTable.title}
              </h3>
              <span className="inline-flex min-w-10 items-center justify-center rounded-full bg-[var(--homepage-highlight-start)] px-3 py-1 font-black text-[var(--homepage-highlight-value)]">
                {numberFormatter.format(rankingHistoryTable.totalTopAppearances)}
              </span>
            </div>

            {rankingHistoryTable.entries.length > 0 ? (
              <TableContainer className="rounded-none border-0">
                <Table>
                  <TableBody>
                    {rankingHistoryTable.entries.map((rankingHistoryEntry) => (
                      <TableRow
                        className="border-t border-[var(--homepage-panel-divider-soft)] text-[var(--homepage-panel-text)] even:bg-[rgba(247,247,247,0.65)]"
                        key={`${rankingHistoryTable.title}-${rankingHistoryEntry.placement}`}
                      >
                        <TableCell>
                          <span className="inline-flex min-w-20 items-center justify-center gap-1.5 rounded-full bg-[var(--homepage-highlight-start)] px-3 py-1 text-sm font-black text-[var(--homepage-highlight-value)]">
                            {renderPlacementIcon(rankingHistoryEntry.placement)}
                            {formatPlacementLabel(rankingHistoryEntry.placement)}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <span className="text-lg font-black text-[var(--homepage-record-value)]">
                            {numberFormatter.format(rankingHistoryEntry.totalTimes)}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <p className="p-5 text-sm font-semibold text-(--homepage-panel-text-soft)">
                Ainda sem premiações neste ranking.
              </p>
            )}
          </article>
        ))}
      </div>

      <div className="mt-10 flex items-center justify-center gap-3 text-(--homepage-panel-text)">
        <ArrowRightLeft className="h-5 w-5 text-[var(--homepage-highlight-label)]" strokeWidth={2.4} />
        <p className="text-[14px] font-black uppercase tracking-[0.16em] text-(--homepage-record-label)">
          Histórico de transferências
        </p>
      </div>

      {honors.transferHistory.length > 0 ? (
        <section className="overflow-hidden rounded-[24px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(245,245,245,0.98)_100%)] shadow-[0_20px_38px_rgba(73,54,20,0.12)]">
          <TableContainer>
            <Table>
              <TableHeader>
                <TableRow className="bg-[linear-gradient(180deg,rgba(247,247,247,0.95)_0%,rgba(238,248,208,0.75)_100%)] text-[var(--homepage-panel-text-strong)]">
                  <TableHead>Data</TableHead>
                  <TableHead>Saindo</TableHead>
                  <TableHead>Chegando</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {honors.transferHistory.map((transferHistoryEntry, transferIndex) => (
                  <TableRow
                    className="border-t border-[var(--homepage-panel-divider-soft)] text-[var(--homepage-panel-text)] even:bg-[rgba(247,247,247,0.65)]"
                    key={transferIndex}
                  >
                    <TableCell>
                      <span className="text-sm font-black text-[var(--homepage-panel-text-strong)]">
                        {transferHistoryEntry.movedAt}
                      </span>
                    </TableCell>

                    <TableCell>
                      <TransferClubCell
                        club={transferHistoryEntry.previousClub}
                        icon={<ArrowDown className="h-5 w-5 shrink-0 text-[var(--destructive)]" />}
                      />
                    </TableCell>

                    <TableCell>
                      <TransferClubCell
                        club={transferHistoryEntry.arrivedClub}
                        icon={<ArrowUp className="h-5 w-5 shrink-0 text-[var(--homepage-highlight-label)]" />}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </section>
      ) : (
        <p className="text-center text-sm font-semibold text-(--homepage-panel-text-soft)">
          Ainda não trocou de clube.
        </p>
      )}
    </section>
  );
}

function TransferClubCell({
  club: { id, imageUrl, name, shortName },
  icon,
}: Readonly<{ club: ProfileClubSummary; icon: ReactNode }>) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {icon}

      <ClubLink className="flex min-w-0 items-center gap-3" clubId={id}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[16px] border border-[var(--homepage-panel-divider)] bg-white shadow-[0_10px_22px_rgba(73,54,20,0.08)]">
          {shortName ? (
            <ClubBadge imageUrl={imageUrl} shortName={shortName} />
          ) : (
            <RemoteImage
              alt={`Escudo ${name}`}
              fallback={
                <Shield aria-label={`Escudo ${name}`} className="h-5 w-5 text-muted-foreground" role="img" />
              }
              imageUrl={imageUrl}
              key={imageUrl}
            />
          )}
        </span>

        <span className="truncate text-base font-black text-[var(--homepage-panel-text-strong)]">{name}</span>
      </ClubLink>
    </div>
  );
}
