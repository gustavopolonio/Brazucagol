"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import { ChatModeration } from "@/components/admin/chat/ChatModeration";
import { AdminNews } from "@/components/admin/news/AdminNews";
import { AdminSeasons } from "@/components/admin/seasons/AdminSeasons";
import { BackgroundPitch } from "@/components/layout/BackgroundPitch";
import { OldScoreboardLogo } from "@/components/layout/OldScoreboardLogo";
import { PanelCard } from "@/components/layout/PanelCard";
import { LogoutButton } from "@/components/session/LogoutButton";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";

/** Without `GameLayout`, because an admin does not play. */
export function AdminPage() {
  const { status } = usePlayerSession();

  return (
    <BackgroundPitch>
      <div className="flex flex-wrap items-center justify-between gap-4 py-5">
        <OldScoreboardLogo />
        <div className="flex items-center gap-5">
          {status === "mock" ? (
            <Link className="text-sm font-black text-white hover:underline" href="/">
              Voltar para o jogo
            </Link>
          ) : null}
          <LogoutButton label="Sair" />
        </div>
      </div>

      <div className="pb-10">
        <PanelCard
          title={
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" />
              Administração
            </span>
          }
        >
          {/* One next to the other instead of tabs, so that a post that is being written is never lost. */}
          <div className="grid gap-5 rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-3 pt-10 pb-4 md:px-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
            <div className="grid min-w-0 gap-5">
              <AdminNews />
              <AdminSeasons />
            </div>
            <ChatModeration />
          </div>
        </PanelCard>
      </div>
    </BackgroundPitch>
  );
}
