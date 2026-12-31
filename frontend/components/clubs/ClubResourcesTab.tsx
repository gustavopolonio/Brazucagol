"use client";

import { canSeeClubItems, type ClubSummary } from "@/components/clubs/club-view";
import { ClubSection } from "@/components/clubs/ClubSection";
import { useClubItems, type useViewerClubRole } from "@/components/clubs/useClub";
import { ItemLotsGrid } from "@/components/inventory/ItemLots";
import { OutdatedItemsNotice } from "@/components/inventory/OutdatedItemsNotice";
import { useItemsRefresh } from "@/components/inventory/useItemsRefresh";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";

/** The coins and the VIPs of the club, for its members, and all its items, for who manages it. */
export function ClubResourcesTab({
  clubId,
  refreshClub,
  resources: { coins, vipsCount },
  viewerRole,
}: Readonly<{
  clubId: string;
  /** Loads the number of VIPs again. */
  refreshClub: () => Promise<void>;
  resources: NonNullable<ClubSummary["resources"]>;
  viewerRole: ReturnType<typeof useViewerClubRole>;
}>) {
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3">
        {[
          { label: "Moedas", value: coins },
          { label: "VIPs guardados", value: vipsCount },
        ].map(({ label, value }) => (
          <div
            className="rounded-[22px] border border-[var(--homepage-vip-border)] bg-[linear-gradient(180deg,var(--homepage-vip-start)_0%,var(--homepage-vip-end)_100%)] p-4 text-center text-[var(--homepage-vip-text)]"
            key={label}
          >
            <dt className="text-xs font-black uppercase tracking-[0.12em]">{label}</dt>
            <dd className="mt-1 text-2xl font-black">{value.toLocaleString("pt-BR")}</dd>
          </div>
        ))}
      </dl>

      <ClubSection title="Itens do clube">
        <ServerListContent emptyMessage="" list={viewerRole.list} onReload={viewerRole.reload}>
          {([role]) =>
            canSeeClubItems(role) ? (
              <ClubItems clubId={clubId} refreshClub={refreshClub} />
            ) : (
              <InfoBox>Só o presidente, o vice-presidente e os diretores podem ver os itens do clube.</InfoBox>
            )
          }
        </ServerListContent>
      </ClubSection>
    </div>
  );
}

function ClubItems({ clubId, refreshClub }: Readonly<{ clubId: string; refreshClub: () => Promise<void> }>) {
  const { content, isOutdated, refresh, reload } = useClubItems(clubId);
  const currentDate = useItemsRefresh(content.status === "ready" ? content.data.items : [], () => {
    void refresh();
    void refreshClub();
  });

  return (
    <ServerDataContent content={content} onReload={reload}>
      {({ expiredItems, items }) => (
        <div className="space-y-4">
          <OutdatedItemsNotice isOutdated={isOutdated} onRefresh={() => void refresh()} />
          {items.length > 0 ? (
            <ItemLotsGrid currentDate={currentDate} items={items} />
          ) : (
            <InfoBox>O clube não tem itens guardados.</InfoBox>
          )}
          {expiredItems.length > 0 ? (
            <div className="space-y-2">
              <h4 className="font-black text-[var(--homepage-panel-text-strong)]">
                Vencidos (não podem mais ser usados nem dados)
              </h4>
              <ItemLotsGrid currentDate={currentDate} isExpired items={expiredItems} />
            </div>
          ) : null}
        </div>
      )}
    </ServerDataContent>
  );
}
