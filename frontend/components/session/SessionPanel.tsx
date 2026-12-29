import type { ReactNode } from "react";

import { BackgroundPitch } from "@/components/layout/BackgroundPitch";
import { OldScoreboardLogo } from "@/components/layout/OldScoreboardLogo";
import { PanelCard } from "@/components/layout/PanelCard";

/** Replaces the whole game screen while the player cannot enter it. */
export function SessionPanel({
  children,
  title,
}: Readonly<{
  children: ReactNode;
  title: string;
}>) {
  return (
    <BackgroundPitch>
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-8 py-10">
        <OldScoreboardLogo />
        <div className="w-full">
          <PanelCard title={title}>
            <div className="flex flex-col items-center gap-5 rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-muted)_100%)] px-6 pb-6 pt-10 text-center text-base font-bold leading-relaxed text-[var(--homepage-panel-text)]">
              {children}
            </div>
          </PanelCard>
        </div>
      </div>
    </BackgroundPitch>
  );
}
