"use client";

import type { ReactNode } from "react";

import { ClubColors } from "@/components/create-player/ClubColors";
import type { ClubChoice } from "@/components/create-player/create-player-view";
import { useClubDetails } from "@/components/create-player/useCreatePlayer";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { ServerDataContent } from "@/components/ui/ServerDataContent";

function DetailList({ children }: Readonly<{ children: ReactNode }>) {
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</dl>;
}

function Detail({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-black uppercase tracking-[0.12em] text-[var(--homepage-panel-text-muted)]">{label}</dt>
      <dd className="break-words text-sm font-black text-[var(--homepage-panel-text-strong)]">{value}</dd>
    </div>
  );
}

/** The chosen club. Render it with the club as `key`. */
export function ClubDetailsBox({ club }: Readonly<{ club: ClubChoice }>) {
  const { content, reload } = useClubDetails(club.id);

  return (
    <section
      aria-label="Clube escolhido"
      className="space-y-4 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white/80 p-4"
    >
      <div className="flex items-center gap-3">
        <ClubCrest {...club} />
        <p className="min-w-0 flex-1 break-words text-base font-black text-[var(--homepage-panel-text-strong)]">{club.name}</p>
        <ClubColors colors={club.colors} />
      </div>
      <DetailList>
        {club.region ? <Detail label="Estado" value={club.region} /> : null}
        {club.divisionName ? <Detail label="Divisão" value={club.divisionName} /> : null}
        {club.stadium ? <Detail label="Estádio" value={club.stadium} /> : null}
      </DetailList>
      <ServerDataContent content={content} onReload={reload}>
        {({ membersCount, president }) => (
          <DetailList>
            <Detail label="Jogadores" value={membersCount.toLocaleString("pt-BR")} />
            <Detail label="Presidente" value={president?.name ?? "Sem presidente"} />
          </DetailList>
        )}
      </ServerDataContent>
    </section>
  );
}
