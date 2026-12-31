"use client";

import { Copy, Share2, UserPlus } from "lucide-react";
import Link from "next/link";

import { getInvitedText } from "@/components/invite/invite-view";
import { useInvite, useInviteLink } from "@/components/invite/useInvite";
import { PanelCard } from "@/components/layout/PanelCard";
import { ProgressBar } from "@/components/layout/ProgressBar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import type { PlayerInvite } from "@/lib/invite-api";

const BOX_CLASS_NAME =
  "rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white/80 p-4 shadow-[0_8px_20px_rgba(73,54,20,0.08)]";
const BUTTON_CLASS_NAME = "gap-2 rounded-full px-6 py-3 text-sm font-black";

export function InvitePage() {
  const { content, reload } = useInvite();

  return (
    <PanelCard
      title={
        <span className="inline-flex items-center gap-2">
          <UserPlus className="h-4 w-4" />
          Convidar amigos
        </span>
      }
    >
      <main className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
        <section className="overflow-hidden rounded-[28px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(245,245,245,0.98)_100%)] px-3 py-3 shadow-[0_20px_38px_rgba(73,54,20,0.12)] md:px-5 md:py-5">
          <ServerDataContent content={content} onReload={reload}>
            {(invite) => (
              <div className="space-y-4 text-[var(--homepage-panel-text)]">
                <p className="font-bold leading-relaxed">
                  Mande o seu link para os amigos. Cada amigo que criar um jogador por ele dá a você 1 VIP de 24 horas,
                  que não expira, até o limite de {invite.maxRewards} recompensas. Quem entra pelo link não recebe VIP.
                </p>
                <InviteLinkBox code={invite.code} />
                <InviteProgress invite={invite} />
                <p className="text-sm font-semibold">
                  Quer mais um VIP?{" "}
                  <Link className="font-black text-[var(--homepage-highlight-label)] underline" href="/compartilhar">
                    Compartilhe o seu jogador no Instagram
                  </Link>
                  .
                </p>
              </div>
            )}
          </ServerDataContent>
        </section>
      </main>
    </PanelCard>
  );
}

function InviteLinkBox({ code }: Readonly<{ code: string }>) {
  const { canShare, copy, feedback, link, share } = useInviteLink(code);

  return (
    <div className={BOX_CLASS_NAME}>
      <label className="text-sm font-black text-[var(--homepage-panel-text-strong)]" htmlFor="invite-link">
        O seu link
      </label>
      <Input
        className="mt-2 w-full rounded-[14px] border border-[var(--homepage-account-item-border)] bg-white px-4 py-3 text-sm font-bold text-[var(--homepage-panel-text-strong)]"
        id="invite-link"
        onFocus={(event) => event.currentTarget.select()}
        readOnly
        value={link}
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button className={BUTTON_CLASS_NAME} onClick={copy} variant="primary">
          <Copy className="h-4 w-4" strokeWidth={3} />
          Copiar link
        </Button>
        {canShare ? (
          <Button className={BUTTON_CLASS_NAME} onClick={share} variant="secondary">
            <Share2 className="h-4 w-4" strokeWidth={3} />
            Compartilhar
          </Button>
        ) : null}
        <p className="text-sm font-bold" role="status">
          {feedback?.text}
        </p>
      </div>
    </div>
  );
}

function InviteProgress({ invite }: Readonly<{ invite: PlayerInvite }>) {
  const { maxRewards, rewardedCount } = invite;

  return (
    <div className={BOX_CLASS_NAME}>
      <p className="text-base font-black text-[var(--homepage-panel-text-strong)]">
        {rewardedCount} de {maxRewards} recompensas
      </p>
      <ProgressBar className="mt-2" progressPercent={(rewardedCount / maxRewards) * 100} />
      <p className="mt-2 text-sm font-semibold">{getInvitedText(invite)}</p>
    </div>
  );
}
