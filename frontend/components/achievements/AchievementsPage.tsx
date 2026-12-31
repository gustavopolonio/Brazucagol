"use client";

import { Award } from "lucide-react";

import { AchievementCards } from "@/components/achievements/AchievementCards";
import {
  getAchievementsProgress,
  type AchievementItem,
} from "@/components/achievements/achievements-view";
import { useAchievements } from "@/components/achievements/useAchievements";
import { PanelCard } from "@/components/layout/PanelCard";
import { ProgressBar } from "@/components/layout/ProgressBar";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";

export function AchievementsPage() {
  const { isOutdated, list, refresh, reload } = useAchievements();

  return (
    <PanelCard
      title={
        <span className="inline-flex items-center gap-2">
          <Award className="h-4 w-4" />
          Conquistas
        </span>
      }
    >
      <main className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
        <section className="overflow-hidden rounded-[28px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(245,245,245,0.98)_100%)] px-3 py-3 shadow-[0_20px_38px_rgba(73,54,20,0.12)] md:px-5 md:py-5">
          {isOutdated ? (
            <div className="pb-5">
              <ServerFailure message="Não foi possível atualizar as conquistas." onReload={refresh} />
            </div>
          ) : null}

          <ServerListContent emptyMessage="Nenhuma conquista cadastrada ainda." list={list} onReload={reload}>
            {(achievementItems) => <AchievementsList achievementItems={achievementItems} />}
          </ServerListContent>
        </section>
      </main>
    </PanelCard>
  );
}

function AchievementsList({ achievementItems }: Readonly<{ achievementItems: AchievementItem[] }>) {
  const { progressPercent, text } = getAchievementsProgress(achievementItems);

  return (
    <>
      <p className="mb-2 text-sm font-black text-[var(--homepage-highlight-label)]">{text}</p>
      <ProgressBar progressPercent={progressPercent} />

      <div className="mt-5">
        <AchievementCards achievementItems={achievementItems} />
      </div>
    </>
  );
}
