"use client";

import { Share2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { PanelCard } from "@/components/layout/PanelCard";
import { ShareClaimBox } from "@/components/share/ShareClaimBox";
import { StoryImageBox } from "@/components/share/StoryImageBox";
import { useStoryPlayer } from "@/components/share/useStoryPlayer";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import { getInstagramProfileUrl, OFFICIAL_INSTAGRAM_HANDLE } from "@/lib/instagram";

const LINK_CLASS_NAME = "font-black text-[var(--homepage-highlight-label)] underline";

export function SharePage() {
  const { content, reload } = useStoryPlayer();

  return (
    <PanelCard
      title={
        <span className="inline-flex items-center gap-2">
          <Share2 className="h-4 w-4" />
          Compartilhar
        </span>
      }
    >
      <main className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
        <section className="space-y-4 overflow-hidden rounded-[28px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(245,245,245,0.98)_100%)] px-3 py-3 text-[var(--homepage-panel-text)] shadow-[0_20px_38px_rgba(73,54,20,0.12)] md:px-5 md:py-5">
          <p className="font-bold leading-relaxed">
            Poste o seu jogador no Story do Instagram e ganhe 1 VIP de 24 horas, que não expira. Cada jogador ganha uma vez.
          </p>

          <ShareBox title="1. Poste o Story">
            <ServerDataContent content={content} onReload={reload}>
              {(player) => <StoryImageBox player={player} />}
            </ServerDataContent>
          </ShareBox>

          <ShareBox title="2. Marque a conta do jogo">
            <ul className="list-disc space-y-1 pl-5 text-sm font-semibold">
              <li>
                No Story, use o adesivo de menção para marcar{" "}
                <a
                  className={LINK_CLASS_NAME}
                  href={getInstagramProfileUrl(OFFICIAL_INSTAGRAM_HANDLE)}
                  rel="noreferrer"
                  target="_blank"
                >
                  @{OFFICIAL_INSTAGRAM_HANDLE}
                </a>
                . O @ que já está na imagem não avisa a conta do jogo: sem a marcação, não vemos o seu Story.
              </li>
              <li>Deixe o seu perfil público até o fim da conferência.</li>
              <li>
                Se quiser, coloque também o adesivo de link com o{" "}
                <Link className={LINK_CLASS_NAME} href="/convidar">
                  seu link de convite
                </Link>
                .
              </li>
            </ul>
          </ShareBox>

          <ShareBox title="3. Já postei">
            <ShareClaimBox />
          </ShareBox>
        </section>
      </main>
    </PanelCard>
  );
}

function ShareBox({ children, title }: Readonly<{ children: ReactNode; title: string }>) {
  return (
    <section className="space-y-3 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white/80 p-4 shadow-[0_8px_20px_rgba(73,54,20,0.08)]">
      <h2 className="text-base font-black text-[var(--homepage-panel-text-strong)]">{title}</h2>
      {children}
    </section>
  );
}
