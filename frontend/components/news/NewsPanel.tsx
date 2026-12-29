import { Newspaper } from "lucide-react";
import type { ReactNode } from "react";

import { PanelCard } from "@/components/layout/PanelCard";
import { NEWS_PANEL_ID } from "@/components/news/news-view";

/** The newspaper around the list of news and around one of them. */
export function NewsPanel({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="scroll-mt-4" id={NEWS_PANEL_ID}>
      <PanelCard
        title={
          <span className="inline-flex items-center gap-2">
            <Newspaper className="h-4 w-4" />
            Notícias
          </span>
        }
      >
        <main className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
          <section
            className="overflow-hidden rounded-[28px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,251,242,0.98)_0%,rgba(244,237,223,0.98)_100%)] p-4 text-[var(--homepage-panel-text)] shadow-[0_20px_38px_rgba(73,54,20,0.12)] md:p-6"
            style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
          >
            <div className="border-b border-[var(--homepage-panel-text-strong)]/25 pb-5">
              <div className="grid items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
                <div className="border-y border-[var(--homepage-panel-text-strong)]/20 py-3 text-center text-[11px] font-black uppercase tracking-[0.22em] text-[var(--homepage-highlight-label)] lg:text-left">
                  Atualizações do jogo
                </div>
                <div className="text-center">
                  <p className="text-[clamp(2.75rem,7vw,5.4rem)] leading-none font-bold uppercase tracking-[0.05em] text-[var(--homepage-panel-text-strong)]">
                    Gazeta
                  </p>
                  <p className="text-[clamp(1.55rem,4vw,2.9rem)] leading-none font-bold uppercase tracking-[0.3em] text-[var(--homepage-record-value)]">
                    BrazucaGol
                  </p>
                </div>
                <div className="border-y border-[var(--homepage-panel-text-strong)]/20 py-3 text-center text-[11px] font-black uppercase tracking-[0.22em] text-[var(--homepage-highlight-label)] lg:text-right">
                  Bastidores, rodadas, clubes e ranking
                </div>
              </div>
            </div>

            {children}
          </section>
        </main>
      </PanelCard>
    </div>
  );
}
