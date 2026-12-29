"use client";

import { ActionBar } from "@/components/layout/ActionBar";
import { ClubBadge } from "@/components/layout/ClubBadge";
import { LevelIconBadge } from "@/components/layout/LevelIconBadge";
import { ProgressBar } from "@/components/layout/ProgressBar";
import { OldScoreboardLogo } from "@/components/layout/OldScoreboardLogo";
import { ProfileStat } from "@/components/layout/ProfileStat";
import type { HeaderPanelData } from "@/components/layout/layoutTypes";
import { toHeaderSummary, type HeaderSummary } from "@/components/layout/player-summary-view";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { getImageUrl } from "@/lib/image-url";
import type { PlayerProfile } from "@/lib/player-profile-api";
import { SERVER_URL } from "@/lib/server-url";
import { useGameplayStore } from "@/stores/gameplayStore";
import { usePlayerProfileStore } from "@/stores/playerProfileStore";
import { Flame, Shield, Star } from "lucide-react";

const fixedProfileStatLabels = [
  "Gols",
  "Temporada",
  "Rodada",
  "Hora",
  "Moedas",
];

const headerPanelData: HeaderPanelData = {
  teamName: "Palmeiras",
  teamLeague: "Liga Brazucagol - Série A",
  levelLabel: "Nível 24",
  currentGoals: 1981,
  nextLevelGoalsRequired: 2389,
  teamBadge: {
    shortName: "PAL",
    imageUrl: "https://upload.wikimedia.org/wikipedia/commons/thumb/6/60/SE_Palmeiras_2025_crest.png/250px-SE_Palmeiras_2025_crest.png",
  },
  profileStats: [
    "1.284",
    "882",
    "118",
    "34",
    "42.800",
  ],
};

const MOCK_HEADER_SUMMARY: HeaderSummary = {
  goalsText: `${headerPanelData.currentGoals}/${headerPanelData.nextLevelGoalsRequired}`,
  levelText: "Special Dark - 39",
  progressPercent: (headerPanelData.currentGoals / headerPanelData.nextLevelGoalsRequired) * 100,
  stats: headerPanelData.profileStats.map((value, index) => ({ label: fixedProfileStatLabels[index] ?? "", value })),
};

export function HeaderPanel() {
  const coins = useGameplayStore((state) => state.coins);
  const playerLevel = useGameplayStore((state) => state.playerLevel);
  const totalGoals = useGameplayStore((state) => state.totalGoals);
  const profile = usePlayerProfileStore((state) => state.profile);
  const { goalsText, levelIconImageUrl, levelText, progressPercent, stats } = SERVER_URL
    ? toHeaderSummary({ coins, playerLevel, profile, totalGoals })
    : MOCK_HEADER_SUMMARY;

  return (
    <section
      className="h-112.5 flex flex-col justify-between relative overflow-hidden rounded-b-[18px] px-6 py-2"
    >
      <div className="flex justify-between relative gap-6 xl:items-start">
        <OldScoreboardLogo />

        <div className="flex gap-6 p-4 rounded-[18px] border border-white/70 bg-[linear-gradient(180deg,var(--homepage-header-overlay-start)_0%,var(--homepage-header-overlay-mid)_48%,var(--homepage-header-overlay-end)_100%)]">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[12px] font-black uppercase tracking-[0.12em] text-white">
              <LevelIconBadge icon={SERVER_URL ? Star : Flame} imageUrl={levelIconImageUrl} />
              <div className="flex flex-col">
                <span>{levelText}</span>
                <div className="text-[13px] font-black uppercase tracking-[0.04em] text-white/95">{goalsText}</div>
              </div>
            </div>

            <ProgressBar className="mb-3" progressPercent={progressPercent} />

            <div className="flex gap-6">
              {stats.map(({ label, value }) => (
                <ProfileStat key={label} label={label} value={value} />
              ))}
            </div>
          </div>

          {SERVER_URL ? (
            <HeaderClubCrest profile={profile} />
          ) : (
            <ClubBadge
              shortName={headerPanelData.teamBadge.shortName}
              imageUrl={headerPanelData.teamBadge.imageUrl}
            />
          )}
        </div>
      </div>

      <ActionBar clubCrestImageUrl={SERVER_URL ? getImageUrl(profile?.club?.logoUrl ?? null) : headerPanelData.teamBadge.imageUrl} />
    </section>
  );
}

function HeaderClubCrest({ profile }: Readonly<{ profile: PlayerProfile | null }>) {
  const imageUrl = getImageUrl(profile?.club?.logoUrl ?? null);
  const clubName = profile?.club?.name ?? "Sem time";

  return (
    <span className="flex w-full max-w-23 items-center justify-center">
      {profile ? (
        <RemoteImage
          alt={`Escudo ${clubName}`}
          fallback={<Shield aria-label={clubName} className="h-14 w-14 text-white/80" role="img" />}
          imageUrl={imageUrl}
          key={imageUrl}
        />
      ) : null}
    </span>
  );
}
