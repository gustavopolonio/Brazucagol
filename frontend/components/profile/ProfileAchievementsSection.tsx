import { Award } from "lucide-react";

import { AchievementCards } from "@/components/achievements/AchievementCards";
import { getAchievementsProgress, type AchievementItem } from "@/components/achievements/achievements-view";
import { ProgressBar } from "@/components/layout/ProgressBar";

/** How many achievements the player has, and which ones. */
export function ProfileAchievementsSection({
  achievementItems,
}: Readonly<{ achievementItems: AchievementItem[] }>) {
  const { progressPercent, text } = getAchievementsProgress(achievementItems);

  return (
    <section className="mt-6 space-y-4 rounded-[18px] border border-(--homepage-panel-divider) bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)]">
      <div className="flex items-center justify-center gap-3 text-(--homepage-panel-text)">
        <Award className="h-5 w-5 text-[var(--homepage-highlight-label)]" strokeWidth={2.4} />
        <p className="text-[14px] font-black uppercase tracking-[0.16em] text-(--homepage-record-label)">
          Conquistas
        </p>
      </div>

      <div>
        <p className="mb-2 text-sm font-black text-[var(--homepage-highlight-label)]">{text}</p>
        <ProgressBar progressPercent={progressPercent} />
      </div>

      <AchievementCards achievementItems={achievementItems.filter(({ isUnlocked }) => isUnlocked)} />
    </section>
  );
}
