"use client";

import { useState } from "react";

import { PanelCard } from "@/components/layout/PanelCard";
import { initialRoundsNavigation, RoundsCalendar } from "@/components/rounds/RoundsCalendar";
import { SeasonRoundsPanel } from "@/components/rounds/SeasonRoundsPanel";
import { buildRoundsTimeline, getCurrentRoundStart } from "@/components/rounds/rounds-data";
import { SERVER_URL } from "@/lib/server-url";
import { CalendarDays } from "lucide-react";

export function RoundsPage() {
  return (
    <PanelCard
      title={
        <span className="inline-flex items-center gap-2">
          <CalendarDays className="h-4 w-4" />
          Acompanhe todas as rodadas da temporada
        </span>
      }
    >
      <main className="space-y-5 rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95 max-sm:pt-14">
        {SERVER_URL ? <SeasonRoundsPanel /> : <MockRounds />}
      </main>
    </PanelCard>
  );
}

function MockRounds() {
  const [referenceDate] = useState(() => new Date());
  const [navigation, setNavigation] = useState(initialRoundsNavigation);
  const rounds = buildRoundsTimeline(getCurrentRoundStart(referenceDate), referenceDate);

  return (
    <RoundsCalendar
      currentRound={rounds.find((round) => round.isCurrentRound)}
      navigation={navigation}
      onNavigationChange={setNavigation}
      rounds={rounds}
    />
  );
}
