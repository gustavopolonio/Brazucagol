"use client";

import { ArrowRightLeft } from "lucide-react";

import { PanelCard } from "@/components/layout/PanelCard";
import { MarketTransfersTable } from "@/components/market/MarketTransfersTable";
import { TransferProposals } from "@/components/market/TransferProposals";
import { SERVER_URL } from "@/lib/server-url";

export function MarketPage() {
  return (
    <PanelCard
      title={
        <span className="inline-flex items-center gap-2">
          <ArrowRightLeft className="h-4 w-4" />
          Central do Mercado
        </span>
      }
    >
      <main className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
        <section className="overflow-hidden rounded-[28px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(245,245,245,0.98)_100%)] shadow-[0_20px_38px_rgba(73,54,20,0.12)]">
          <div className="border-b border-[var(--homepage-panel-divider)] bg-[linear-gradient(135deg,rgba(132,212,0,0.18)_0%,rgba(78,182,255,0.16)_100%)] px-5 py-5 md:px-7">
            <div className="flex flex-col gap-3">
              <div className="inline-flex w-fit items-center gap-3 rounded-full bg-white/80 px-4 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]">
                <ArrowRightLeft className="h-5 w-5 text-[var(--homepage-highlight-label)]" />
                <span className="text-sm font-black uppercase tracking-[0.16em] text-[var(--homepage-highlight-label)]">
                  {SERVER_URL ? "Propostas de transferência" : "Últimas movimentações"}
                </span>
              </div>
              <p className="text-sm font-semibold text-[var(--homepage-panel-text)] md:text-base">
                {SERVER_URL
                  ? "Responda às propostas dos clubes que querem você. Presidentes e vice-presidentes também contratam por aqui."
                  : "Acompanhe as trocas de clube mais recentes e veja quem está saindo, chegando e movimentando o mercado do Brazucagol."}
              </p>
            </div>
          </div>

          <div className="px-3 py-3 md:px-5 md:py-5">
            {SERVER_URL ? <TransferProposals /> : <MarketTransfersTable />}
          </div>
        </section>
      </main>
    </PanelCard>
  );
}
