"use client";

import { toSeasonRecordCards, type SeasonRecordCard } from "@/components/awards/season-records-view";
import { ClubCrest } from "@/components/rounds/ClubCrest";
import { useServerList } from "@/components/session/useServerList";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { competitionsApi } from "@/lib/competitions-api";

export async function loadSeasonRecordCards(signal: AbortSignal): Promise<SeasonRecordCard[]> {
  const currentSeason = await competitionsApi.getCurrentSeason(signal);

  return currentSeason ? toSeasonRecordCards(await competitionsApi.getSeasonRecords(currentSeason.id, signal)) : [];
}

/** Who has the records of the current season for now, with the data of the API. */
export function SeasonRecords() {
  const { list, reload } = useServerList(loadSeasonRecordCards, "Não foi possível carregar os recordes.");

  return (
    <section aria-label="Recordes da temporada atual" className="mt-5">
      <ServerListContent
        emptyMessage="Ainda não há recordes na temporada atual."
        list={list}
        onReload={reload}
      >
        {(recordCards) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {recordCards.map((recordCard) => (
              <article
                className="rounded-[24px] border border-[var(--homepage-panel-border)] bg-white p-5 shadow-[0_16px_34px_rgba(73,54,20,0.1)]"
                key={recordCard.type}
              >
                <p className="font-black text-[var(--homepage-highlight-label)]">{recordCard.title} até agora</p>
                <p className="mt-1 text-2xl font-black text-[var(--homepage-record-value)]">
                  {recordCard.goals.toLocaleString("pt-BR")} {recordCard.goals === 1 ? "gol" : "gols"}
                </p>
                <RecordHolders holders={recordCard.holders} />
              </article>
            ))}
          </div>
        )}
      </ServerListContent>
    </section>
  );
}

function RecordHolders({ holders }: Readonly<{ holders: SeasonRecordCard["holders"] }>) {
  if (holders.length === 0) {
    return <p className="mt-2 text-sm font-semibold text-[var(--homepage-panel-text)]">O dono do recorde não joga mais.</p>;
  }

  return (
    <ul className="mt-2 space-y-2">
      {holders.map((holder) => (
        <li className="flex items-center gap-2 text-sm text-[var(--homepage-panel-text)]" key={holder.id}>
          <ClubCrest
            className="h-7 w-7 text-muted-foreground"
            clubName={holder.clubName ?? "Sem time"}
            imageUrl={holder.clubImageUrl}
          />
          <span className="min-w-0 wrap-anywhere">
            <strong className="text-[var(--homepage-panel-text-strong)]">{holder.playerName}</strong>{" "}
            ({holder.clubName ?? "sem time"})
          </span>
        </li>
      ))}
    </ul>
  );
}
