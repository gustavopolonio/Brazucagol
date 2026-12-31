import type {
  ClubTitleCount,
  PlayerProfileData,
  ProfileClubSummary,
  RankingHistoryEntry,
} from "@/components/profile/profileTypes";
import type { ClubTitle, PlacementCount, ProfileClub, PublicPlayerProfile } from "@/lib/public-profile-api";

import { formatBrasiliaDate, formatBrasiliaDateTime } from "../../lib/brasiliaTime.ts";
import { getImageUrl } from "../../lib/image-url.ts";
import { toAchievementItem } from "../achievements/achievements-view.ts";
import { toAvatar3dKit } from "../avatar3d/avatar3dKit.ts";

export const PLAYER_PANEL_ID = "jogador";

const NO_VALUE_TEXT = "–";

/** Without `player`, which is not a role to show. */
const CLUB_ROLE_LABELS = new Map([
  ["captain", "capitão"],
  ["director", "diretor"],
  ["president", "presidente"],
  ["vice_president", "vice-presidente"],
]);

export function getPlayerHref(playerId: string): string {
  return `/jogadores/${encodeURIComponent(playerId)}#${PLAYER_PANEL_ID}`;
}

function formatCount(count: number | null): string {
  return count?.toLocaleString("pt-BR") ?? NO_VALUE_TEXT;
}

function toClubTitleCount({ competitionName, competitionType, titlesCount }: ClubTitle): ClubTitleCount {
  return { color: competitionType === "league" ? "#d4a017" : "#1f9d55", competitionName, titlesCount };
}

function toRankingHistory(placementCounts: PlacementCount[]): RankingHistoryEntry[] {
  return placementCounts.map(({ placement, timesCount }) => ({ placement, totalTimes: timesCount }));
}

function toProfileClubSummary({ id, logoUrl, name }: ProfileClub): ProfileClubSummary {
  return { id, imageUrl: getImageUrl(logoUrl), name };
}

export function toPlayerProfileData({
  achievements,
  avatar,
  club,
  clubTitles,
  isDeleted,
  level,
  name,
  rankingPlacements,
  seasonPlacements,
  stats,
  transfers,
}: PublicPlayerProfile): PlayerProfileData {
  return {
    achievements: achievements.map(toAchievementItem),
    avatar3dConfig: avatar,
    avatar3dKit: toAvatar3dKit(club),
    clubId: club?.id,
    clubImageUrl: getImageUrl(club?.logoUrl ?? null),
    clubName: club?.name ?? null,
    clubRoleLabel: CLUB_ROLE_LABELS.get(club?.role ?? ""),
    conversionMetrics: [
      { convertedGoals: stats.penalty.goals, label: "Pênalti", totalTries: stats.penalty.attempts },
      { convertedGoals: stats.freeKick.goals, label: "Falta", totalTries: stats.freeKick.attempts },
      { convertedGoals: stats.trail.goals, label: "Tiki-taka", totalTries: stats.trail.attempts },
    ],
    honors: {
      clubTitles: clubTitles.map(toClubTitleCount),
      individualSeasonTopFinishes: seasonPlacements.map(({ placement, seasonName }) => ({
        placement,
        seasonLabel: seasonName,
      })),
      rankingHistory: {
        topHora: toRankingHistory(rankingPlacements.hour),
        topRodada: toRankingHistory(rankingPlacements.round),
        topTemporada: toRankingHistory(rankingPlacements.season),
      },
      transferHistory: transfers.map(({ fromClub, toClub, transferredAt }) => ({
        arrivedClub: toProfileClubSummary(toClub),
        movedAt: formatBrasiliaDateTime(new Date(transferredAt)),
        previousClub: toProfileClubSummary(fromClub),
      })),
    },
    isCaptain: club?.role === "captain",
    isDeleted,
    kickSummaryStats: [
      { label: "Gols", value: formatCount(stats.totalGoals) },
      { label: "Temporada", value: formatCount(stats.seasonGoals) },
      { label: "Rodada", value: formatCount(stats.roundGoals) },
      { label: "Hora", value: formatCount(stats.hourGoals) },
      {
        label: "Estreia",
        value: stats.firstMatchAt ? formatBrasiliaDate(new Date(stats.firstMatchAt)) : NO_VALUE_TEXT,
      },
    ],
    level: { iconImageUrl: getImageUrl(level.iconUrl), name: level.name, number: level.id },
    overallTopRank: stats.rankingPosition ?? undefined,
    playerName: name,
  };
}
