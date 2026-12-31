"use client";

import { NotificationsBell } from "@/components/layout/NotificationsBell";
import { PlayerAvatar } from "@/components/layout/PlayerAvatar";
import { PlayerJerseyNameplate } from "@/components/layout/PlayerJerseyNameplate";
import { RoundClock } from "@/components/layout/RoundClock";
import { ScoreboardTimer } from "@/components/layout/ScoreboardTimer";
import type { TopBarData } from "@/components/layout/layoutTypes";
import { getShirtColor } from "@/components/layout/player-summary-view";
import { LogoutButton } from "@/components/session/LogoutButton";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import { SERVER_URL } from "@/lib/server-url";
import { usePlayerProfileStore } from "@/stores/playerProfileStore";
import { Search } from "lucide-react";

const topBarData: TopBarData = {
  searchPlaceholder: "Procurar jogador por nome",
  currentRoundLabel: "19",
  onlineCount: "584",
  countdown: "15:01:34",
  currentSeasonLabel: "39",
  playerName: "Canhotinha10",
  clubPrimaryColor: "var(--club-auriverde-primary)",
  clubSecondaryColor: "var(--club-auriverde-secondary)",
  logoutLabel: "Sair",
};

export function TopBar() {
  const serverPlayerName = usePlayerProfileStore((state) => state.profile?.name);
  const serverShirtColor = usePlayerProfileStore((state) => getShirtColor(state.profile));
  const playerName = SERVER_URL ? serverPlayerName ?? "–" : topBarData.playerName;

  return (
    <section
      className={cn(
        "px-3 py-1.5 grid grid-cols-1 gap-2 text-white bg-[linear-gradient(180deg,var(--homepage-header-overlay-start)_0%,var(--homepage-header-overlay-mid)_48%,var(--homepage-header-overlay-end)_100%)] xl:items-center",
        // The notifications bell needs more room.
        SERVER_URL ? "xl:grid-cols-[340px_minmax(0,1fr)_340px]" : "xl:grid-cols-[300px_minmax(0,1fr)_300px]",
      )}
    >
      <label className="block rounded-full border border-(--homepage-search-border) bg-[linear-gradient(180deg,var(--homepage-search-start)_0%,var(--homepage-search-end)_100%)] px-3 py-1 shadow-[0_1px_0_var(--homepage-topbar-inset)_inset]">
        <span className="sr-only">{topBarData.searchPlaceholder}</span>
        <div className="flex items-center gap-2 px-2">
          <Search className="h-4 w-4 text-white/80" strokeWidth={2.5} />
          <Input
            className="w-full bg-transparent text-[13px] font-black text-white outline-none placeholder:text-white/70"
            placeholder={topBarData.searchPlaceholder}
            type="text"
          />
        </div>
      </label>

      {SERVER_URL ? (
        <RoundClock />
      ) : (
        <div className="grid gap-2 text-center sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <p className="text-[12px] font-black uppercase tracking-[0.12em]">{topBarData.currentSeasonLabel}ª temporada</p>
          <ScoreboardTimer countdown={topBarData.countdown} />
          <p className="text-[12px] font-black uppercase tracking-[0.12em]">{topBarData.currentRoundLabel}ª rodada</p>
        </div>
      )}

      <div className={cn("flex items-center justify-end", SERVER_URL ? "gap-3" : "gap-6")}>
        <div className="flex min-w-0 items-center gap-2">
          <PlayerAvatar playerName={playerName} />
          <PlayerJerseyNameplate
            playerName={playerName}
            primaryColor={SERVER_URL ? serverShirtColor : topBarData.clubPrimaryColor}
          />
        </div>
        <NotificationsBell />
        <LogoutButton label={topBarData.logoutLabel} />
      </div>
    </section>
  );
}
