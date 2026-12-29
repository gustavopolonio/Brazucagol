"use client";

import { Trophy, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
  getUnlockedAchievementName,
  getUnlockNoticeText,
  isAchievementUnlock,
} from "@/components/achievements/achievements-view";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { Button } from "@/components/ui/Button";
import { getGameSocketClient } from "@/lib/game-socket";

/** Tells the player about each achievement when it is unlocked, in any screen: render it once. */
export function AchievementUnlockNotice() {
  const { status } = usePlayerSession();

  return status === "ready" ? <UnlockedAchievements /> : null;
}

function UnlockedAchievements() {
  /** The ones since the notice was closed. */
  const [achievementNames, setAchievementNames] = useState<(string | null)[]>([]);

  useEffect(
    () =>
      getGameSocketClient()?.on("player:notification", (notification) => {
        if (isAchievementUnlock(notification)) {
          setAchievementNames((currentNames) => [...currentNames, getUnlockedAchievementName(notification)]);
        }
      }),
    [],
  );

  function close() {
    setAchievementNames([]);
  }

  // Below the kick scene, which must not show the result of the kick before the ball arrives.
  return (
    <div className="pointer-events-none fixed inset-x-4 top-4 z-40 flex justify-center" role="status">
      {achievementNames.length > 0 ? (
        <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[18px] border border-[var(--homepage-highlight-border)] bg-[linear-gradient(180deg,var(--homepage-highlight-start)_0%,var(--homepage-highlight-end)_100%)] p-4 shadow-[0_16px_34px_rgba(73,54,20,0.3)]">
          <Trophy className="h-6 w-6 shrink-0 text-[var(--homepage-highlight-label)]" strokeWidth={2.5} />
          <div className="min-w-0 flex-1 text-sm font-black text-[var(--homepage-panel-text-strong)]">
            <p className="wrap-anywhere">{getUnlockNoticeText(achievementNames)}</p>
            <Link
              className="mt-1 inline-block text-[var(--homepage-highlight-label)] underline"
              href="/conquistas"
              onClick={close}
            >
              Ver conquistas
            </Link>
          </div>
          <Button
            aria-label="Fechar aviso"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/70"
            onClick={close}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
