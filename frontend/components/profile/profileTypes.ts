import type { LucideIcon } from "lucide-react";

import type { AchievementItem } from "@/components/achievements/achievements-view";
import type { Avatar3dConfig, Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";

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
  seasonLabel: string;
};

export type ClubTitleCount = {
  color: string;
  competitionName: string;
  titlesCount: number;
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

export type ProfileClubSummary = {
  id?: string;
  imageUrl?: string;
  name: string;
  /** Only in the mock data: the clubs of the API have no short name. */
  shortName?: string;
};

export type PlayerTransferHistoryEntry = {
  arrivedClub: ProfileClubSummary;
  movedAt: string;
  previousClub: ProfileClubSummary;
};

export type RolePresentation = {
  compactLabel: string;
  fullLabel: string;
  colorClassName: string;
};

export type PlayerHonors = {
  /** From the newest season to the oldest one. */
  individualSeasonTopFinishes: SeasonalTopFinish[];
  clubTitles: ClubTitleCount[];
  rankingHistory: PlayerRankingHistory;
  transferHistory: PlayerTransferHistoryEntry[];
};

/** The screen hides the optional fields that are missing. */
export type PlayerProfileData = {
  /** Only in the real data. */
  achievements?: AchievementItem[];
  /** Only in the real data. The own profile shows the avatar of `usePlayerAvatar3dStore` instead. */
  avatar3dConfig?: Avatar3dConfig;
  /** Only in the real data: the avatar has the default kit with the mock data. */
  avatar3dKit?: Avatar3dKit;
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
  /** The account was deleted, so nobody receives a message. */
  isDeleted?: boolean;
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
