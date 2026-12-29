"use client";

import { useState } from "react";

import { ClubSection } from "@/components/clubs/ClubSection";
import type { ClubMovement } from "@/components/clubs/management/management-view";
import { useClubMovements } from "@/components/clubs/management/useClubManagement";
import { formatDateTime } from "@/components/market/market-view";
import { Button } from "@/components/ui/Button";
import { ServerListContent } from "@/components/ui/ServerListContent";

const MOVEMENTS_PER_PAGE = 20;

/** The items that the club gave and the ones that it bought. Every member can see them. */
export function ClubMovementsTab({ clubId }: Readonly<{ clubId: string }>) {
  const { list, reload } = useClubMovements(clubId);

  return (
    <ClubSection title="Movimentações">
      <p className="mb-4 text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
        Os itens que o clube deu aos jogadores e o que ele comprou. Os prêmios que o clube recebe não aparecem aqui.
      </p>
      <ServerListContent emptyMessage="O clube ainda não deu nem comprou nenhum item." list={list} onReload={reload}>
        {(movements) => <MovementList movements={movements} />}
      </ServerListContent>
    </ClubSection>
  );
}

/** The API sends every movement at once, so the pages are only of the screen. */
function MovementList({ movements }: Readonly<{ movements: ClubMovement[] }>) {
  const [visibleMovementsCount, setVisibleMovementsCount] = useState(MOVEMENTS_PER_PAGE);

  return (
    <>
      <ul className="space-y-2">
        {movements.slice(0, visibleMovementsCount).map(({ costText, date, description, id, reason, title }) => (
          <li
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2"
            key={id}
          >
            <div className="min-w-0">
              <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{title}</p>
              <p className="text-sm font-semibold wrap-anywhere text-[var(--homepage-panel-text)]">
                {description}
                {reason ? ` · Motivo: ${reason}` : null}
              </p>
              <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">{formatDateTime(date)}</p>
            </div>
            {costText ? (
              <span className="text-sm font-black text-[var(--homepage-panel-text-strong)]">− {costText}</span>
            ) : null}
          </li>
        ))}
      </ul>

      {visibleMovementsCount < movements.length ? (
        <div className="mt-4 flex justify-center">
          <Button
            className="rounded-full px-5 py-3 text-sm"
            onClick={() => setVisibleMovementsCount((currentCount) => currentCount + MOVEMENTS_PER_PAGE)}
            variant="secondary"
          >
            Carregar mais {MOVEMENTS_PER_PAGE}
          </Button>
        </div>
      ) : null}
    </>
  );
}
