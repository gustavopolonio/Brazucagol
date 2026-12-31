"use client";

import { useState } from "react";

import { toPurchaseRow } from "@/components/store/store-view";
import { Button } from "@/components/ui/Button";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import type { PlayerPurchase } from "@/lib/store-api";

const PURCHASES_PER_PAGE = 20;

/** The API sends every purchase at once, so the pages are only of the screen. */
export function PurchaseHistory({
  onReload,
  purchases,
}: Readonly<{
  onReload: () => void;
  /** `null` when they could not be loaded. */
  purchases: PlayerPurchase[] | null;
}>) {
  const [visiblePurchasesCount, setVisiblePurchasesCount] = useState(PURCHASES_PER_PAGE);

  return (
    <section className="rounded-[22px] border border-[var(--homepage-panel-divider)] bg-white/90 p-4 shadow-[0_10px_24px_rgba(73,54,20,0.08)]">
      <h2 className="mb-3 text-lg font-black text-[var(--homepage-panel-text-strong)]">Minhas compras</h2>

      {purchases === null ? (
        <ServerFailure message="Não foi possível carregar as suas compras." onReload={onReload} />
      ) : null}

      {purchases?.length === 0 ? (
        <p className="text-sm font-bold text-[var(--homepage-panel-text-muted)]">Você ainda não comprou nada.</p>
      ) : null}

      {purchases && purchases.length > 0 ? (
        <ul className="space-y-2">
          {purchases
            .slice(0, visiblePurchasesCount)
            .map(toPurchaseRow)
            .map(({ dateText, id, priceText, title }) => (
              <li className="rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2" key={id}>
                <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{title}</p>
                <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">{priceText}</p>
                <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">{dateText} (Brasília)</p>
              </li>
            ))}
        </ul>
      ) : null}

      {purchases && visiblePurchasesCount < purchases.length ? (
        <div className="mt-4 flex justify-center">
          <Button
            className="rounded-full px-5 py-3 text-sm"
            onClick={() => setVisiblePurchasesCount((currentCount) => currentCount + PURCHASES_PER_PAGE)}
            variant="secondary"
          >
            Carregar mais {PURCHASES_PER_PAGE}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
