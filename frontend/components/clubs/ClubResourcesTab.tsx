"use client";

import { canSeeClubItems, type ClubSummary } from "@/components/clubs/club-view";
import { ClubSection } from "@/components/clubs/ClubSection";
import { useClubItems, type useViewerClubRole } from "@/components/clubs/useClub";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerListContent } from "@/components/ui/ServerListContent";

/** The coins and the VIPs of the club, for its members, and all its items, for who manages it. */
export function ClubResourcesTab({
  clubId,
  resources: { coins, vipsCount },
  viewerRole,
}: Readonly<{
  clubId: string;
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
              <ClubItems clubId={clubId} />
            ) : (
              <InfoBox>Só o presidente, o vice-presidente e os diretores podem ver os itens do clube.</InfoBox>
            )
          }
        </ServerListContent>
      </ClubSection>
    </div>
  );
}

function ClubItems({ clubId }: Readonly<{ clubId: string }>) {
  const { list, reload } = useClubItems(clubId);

  return (
    <ServerListContent emptyMessage="O clube não tem itens guardados." list={list} onReload={reload}>
      {(items) => (
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map(({ id, name, quantity }) => (
            <li
              className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2 font-black text-[var(--homepage-panel-text-strong)]"
              key={id}
            >
              <span className="min-w-0 wrap-anywhere">{name}</span>
              <span className="shrink-0">x{quantity.toLocaleString("pt-BR")}</span>
            </li>
          ))}
        </ul>
      )}
    </ServerListContent>
  );
}
