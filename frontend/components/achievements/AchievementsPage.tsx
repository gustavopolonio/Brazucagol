"use client";

import type { LucideIcon } from "lucide-react";
import {
  ArrowRightLeft,
  Award,
  CircleDot,
  Clock,
  Crown,
  Flame,
  Gem,
  Lock,
  Medal,
  Rocket,
  Shield,
  ShoppingCart,
  Star,
  Target,
  Trophy,
} from "lucide-react";

import {
  getAchievementsProgress,
  type AchievementItem,
} from "@/components/achievements/achievements-view";
import { useAchievements } from "@/components/achievements/useAchievements";
import { PanelCard } from "@/components/layout/PanelCard";
import { ProgressBar } from "@/components/layout/ProgressBar";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { cn } from "@/lib/cn";

/** The keys are the ones of `backend/src/config/achievements.ts`. A new one shows a medal until it is here. */
const iconByKey = new Map<string, LucideIcon>([
  ["first_goal", CircleDot],
  ["goals_100", Target],
  ["goals_1000", Flame],
  ["goals_10000", Rocket],
  ["goals_100000", Crown],
  ["level_10", Star],
  ["level_25", Star],
  ["level_50", Star],
  ["first_vip_activated", Gem],
  ["first_purchase", ShoppingCart],
  ["joined_club", Shield],
  ["first_transfer", ArrowRightLeft],
  ["became_president", Crown],
  ["hour_top_3", Clock],
  ["round_top_3", Medal],
  ["season_top_10", Trophy],
  ["season_record_holder", Award],
]);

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

      <ul className="mt-5 grid gap-3 md:grid-cols-2">
        {achievementItems.map((achievementItem) => (
          <AchievementCard
            achievementItem={achievementItem}
            icon={iconByKey.get(achievementItem.iconKey) ?? Medal}
            key={achievementItem.code}
          />
        ))}
      </ul>
    </>
  );
}

function AchievementCard({
  achievementItem,
  icon: Icon,
}: Readonly<{
  achievementItem: AchievementItem;
  icon: LucideIcon;
}>) {
  const { description, isUnlocked, name, statusText } = achievementItem;

  return (
    <li
      className={cn(
        "flex items-center gap-4 rounded-[18px] border p-4",
        isUnlocked
          ? "border-[var(--homepage-highlight-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(238,248,208,0.7)_100%)]"
          : "border-dashed border-[var(--homepage-panel-divider)] bg-[rgba(247,247,247,0.65)]",
      )}
    >
      <span
        className={cn(
          "flex h-12 w-12 shrink-0 items-center justify-center rounded-full",
          isUnlocked
            ? "bg-[var(--homepage-highlight-start)] text-[var(--homepage-highlight-value)]"
            : "bg-[var(--homepage-panel-divider)] text-[var(--homepage-panel-text-muted)]",
        )}
      >
        <Icon className="h-6 w-6" strokeWidth={2.5} />
      </span>

      <div className="min-w-0">
        <h2
          className={cn(
            "text-base font-black wrap-anywhere",
            isUnlocked ? "text-[var(--homepage-panel-text-strong)]" : "text-[var(--homepage-panel-text-muted)]",
          )}
        >
          {name}
        </h2>
        <p className="mt-1 text-sm font-semibold wrap-anywhere text-[var(--homepage-panel-text)]">{description}</p>
        <p
          className={cn(
            "mt-2 inline-flex items-center gap-1.5 text-xs font-black",
            isUnlocked ? "text-[var(--homepage-highlight-label)]" : "text-[var(--homepage-panel-text-muted)]",
          )}
        >
          {isUnlocked ? null : <Lock className="h-3.5 w-3.5" strokeWidth={3} />}
          {statusText}
        </p>
      </div>
    </li>
  );
}
