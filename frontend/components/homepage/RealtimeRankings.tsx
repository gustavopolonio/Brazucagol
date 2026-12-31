"use client";

import { RankingCard } from "@/components/homepage/RankingCard";
import { SeasonRecordBox } from "@/components/homepage/SeasonRecordBox";
import { useSeasonRecords } from "@/components/homepage/useSeasonRecords";
import type { SeasonRecord } from "@/lib/competitions-api";
import { getLeaderboardMessage, getRankingEntries } from "@/lib/realtime-view";
import { useRealtimeStore, type LeaderboardPeriod } from "@/stores/realtimeStore";
import { useSocketConnectionStore } from "@/stores/socketConnectionStore";

const rankingCards: { period: LeaderboardPeriod; recordType?: SeasonRecord["type"]; title: string }[] = [
  { period: "hour", recordType: "hour_goals", title: "HORA" },
  { period: "round", recordType: "round_goals", title: "RODADA" },
  { period: "season", title: "TEMPORADA" },
];

export function RealtimeRankings() {
  const leaderboards = useRealtimeStore((state) => state.leaderboards);
  const updatedTimestamp = useRealtimeStore((state) => state.leaderboardsUpdatedTimestamp);
  const lastError = useSocketConnectionStore((state) => state.lastError);
  const status = useSocketConnectionStore((state) => state.status);
  const seasonRecords = useSeasonRecords();

  return (
    <>
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr_1fr]">
        {rankingCards.map(({ period, recordType, title }) => {
          const leaderboard = leaderboards[period];

          return (
            <RankingCard
              entries={getRankingEntries(leaderboard.value)}
              isOutdated={!leaderboard.isCurrent}
              key={period}
              message={getLeaderboardMessage(period, leaderboard, { lastError, status })}
              recordContent={recordType ? <SeasonRecordBox seasonRecords={seasonRecords} type={recordType} /> : null}
              title={title}
            />
          );
        })}
      </div>

      {updatedTimestamp ? (
        <p className="mt-4 rounded-[16px] border border-(--homepage-refresh-border) bg-[linear-gradient(180deg,var(--homepage-refresh-start)_0%,var(--homepage-refresh-end)_100%)] px-4 py-3 text-[12px] font-black tracking-[0.08em] text-(--homepage-highlight-label)">
          Última atualização: {new Date(updatedTimestamp).toLocaleTimeString("pt-BR")}
        </p>
      ) : null}
    </>
  );
}
