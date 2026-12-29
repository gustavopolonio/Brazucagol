import type { LucideIcon } from "lucide-react";

export type LevelData = {
  /** Only in the mock data: the API sends `iconImageUrl`. */
  icon?: LucideIcon;
  iconImageUrl?: string;
  name: string | null;
  number: number;
};

export type KickSummaryStat = {
  label: string;
  value: string;
};

export type ConversionMetric = {
  label: string;
  convertedGoals: number;
  totalTries: number;
};

export type SeasonalTopFinish = {
  placement: number;
  seasonNumber: number;
};

export type ClubAchievementCounts = {
  leagueTitles: number;
  copaBrasilTitles: number;
  copaBrazucagolTitles: number;
};

export type RankingHistoryEntry = {
  placement: number;
  totalTimes: number;
};

export type PlayerRankingHistory = {
  topHora: RankingHistoryEntry[];
  topRodada: RankingHistoryEntry[];
  topTemporada: RankingHistoryEntry[];
};

export type PlayerTransferHistoryEntry = {
  arrivedClubImageUrl?: string;
  arrivedClubName: string;
  arrivedClubShortName: string;
  movedAt: string;
  previousClubImageUrl?: string;
  previousClubName: string;
  previousClubShortName: string;
};

export type RolePresentation = {
  compactLabel: string;
  fullLabel: string;
  colorClassName: string;
};

export type PlayerHonors = {
  individualSeasonTopFinishes: SeasonalTopFinish[];
  clubAchievementCounts: ClubAchievementCounts;
  rankingHistory: PlayerRankingHistory;
  transferHistory: PlayerTransferHistoryEntry[];
};

/** The screen hides the optional fields that are missing and a `conversionMetrics` without items. */
export type PlayerProfileData = {
  playerName: string;
  clubId?: string;
  /** `null` when the player has no club. */
  clubName: string | null;
  /** Only in the mock data: the clubs of the API have no short name. */
  clubShortName?: string;
  clubImageUrl?: string;
  clubRoleLabel?: string;
  isCaptain?: boolean;
  isClubRepresentative?: boolean;
  bio?: string;
  avatarUrl?: string;
  level: LevelData;
  overallTopRank?: number;
  currentGoals?: number;
  nextLevelGoalsRequired?: number;
  kickSummaryStats: KickSummaryStat[];
  conversionMetrics: ConversionMetric[];
  honors?: PlayerHonors;
};
