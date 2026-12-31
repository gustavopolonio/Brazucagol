import { recordTitleByType, type SeasonRecordCard } from "@/components/awards/season-records-view";
import { RankingClubCrest } from "@/components/homepage/RankingClubCrest";
import type { RefreshedItems } from "@/components/inventory/useItemsRefresh";
import { Button } from "@/components/ui/Button";

/** Many players can have the same record, for example 1 goal in the first hour of the season. */
const SHOWN_HOLDERS_LIMIT = 3;

/** The record of the current season that goes with the ranking of the hour or of the round. */
export function SeasonRecordBox({
  seasonRecords: { content, isOutdated, refresh, reload },
  type,
}: Readonly<{
  seasonRecords: Pick<RefreshedItems<SeasonRecordCard[]>, "content" | "isOutdated" | "refresh" | "reload">;
  type: SeasonRecordCard["type"];
}>) {
  return (
    <section
      aria-label={`${recordTitleByType[type]} na temporada atual`}
      className="mx-2 mt-3 rounded-2xl border border-(--homepage-highlight-border) bg-[linear-gradient(180deg,var(--homepage-highlight-start)_0%,var(--homepage-highlight-end)_100%)] px-2 py-2 shadow-[0_1px_0_var(--homepage-highlight-inset)_inset]"
    >
      <p className="px-1 pb-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-(--homepage-highlight-label)">
        {recordTitleByType[type]} na temporada
      </p>

      {content.status === "loading" ? <RecordText>Carregando...</RecordText> : null}
      {content.status === "failed" ? <RecordFailure message={content.failure.message} onRetry={reload} /> : null}
      {content.status === "ready" ? (
        <>
          {isOutdated ? (
            <RecordFailure message="Não foi possível atualizar o recorde." onRetry={() => void refresh()} />
          ) : null}
          <RecordContent recordCard={content.data.find((recordCard) => recordCard.type === type)} />
        </>
      ) : null}
    </section>
  );
}

function RecordText({ children }: Readonly<{ children: string }>) {
  return <p className="px-1 text-[12px] font-bold text-(--homepage-panel-text-soft)">{children}</p>;
}

function RecordFailure({ message, onRetry }: Readonly<{ message: string; onRetry: () => void }>) {
  return (
    <div className="flex flex-wrap items-center gap-2 pb-1.5 text-[12px] font-black" role="status">
      <RecordText>{message}</RecordText>
      <Button onClick={onRetry} radius="full" size="compact" variant="primary">
        Tentar novamente
      </Button>
    </div>
  );
}

function RecordContent({ recordCard }: Readonly<{ recordCard: SeasonRecordCard | undefined }>) {
  if (!recordCard) {
    return <RecordText>Ainda não há recorde na temporada atual.</RecordText>;
  }

  const { goals, holders, recordedAtText } = recordCard;
  const hiddenHoldersCount = Math.max(0, holders.length - SHOWN_HOLDERS_LIMIT);

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        {holders.length > 0 ? (
          <ul className="space-y-1">
            {holders.slice(0, SHOWN_HOLDERS_LIMIT).map(({ clubImageUrl, clubName, id, playerName }) => (
              <li className="grid grid-cols-[34px_minmax(0,1fr)] items-center gap-0.5" key={id}>
                <RankingClubCrest imageUrl={clubImageUrl} key={clubImageUrl} />
                <div className="min-w-0 px-1">
                  <p className="truncate text-[13px] font-black text-(--homepage-row-name)">{playerName}</p>
                  <p className="truncate text-[11px] font-bold text-muted-foreground">{clubName ?? "Sem time"}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <RecordText>O dono do recorde não joga mais.</RecordText>
        )}
        <span className="pr-2 text-right text-[13px] font-black text-(--homepage-highlight-value)">
          {goals.toLocaleString("pt-BR")} {goals === 1 ? "gol" : "gols"}
        </span>
      </div>
      {hiddenHoldersCount > 0 ? (
        <RecordText>{`e mais ${hiddenHoldersCount.toLocaleString("pt-BR")} com o mesmo recorde`}</RecordText>
      ) : null}
      <p className="px-1 pt-1.5 text-[11px] font-bold text-muted-foreground">
        Registrado em {recordedAtText} (Brasília)
      </p>
    </>
  );
}
