export type {
  AccountOption,
  ActionButtonData,
  ClubBadgeData,
  HeaderPanelData,
  MenuItem,
  TopBarData,
} from "@/components/layout/layoutTypes";

export type RankingEntry = {
  position: number;
  playerName: string;
  /** Only in the mock data: the server does not have it. */
  clubShortName?: string;
  /** Missing when the player has no club, or when it is not known. */
  clubName?: string;
  clubImageUrl?: string;
  score: number;
};

export type StatusPillData = {
  label: string;
  value: string;
};

export type RecordCardData = {
  title: string;
  clubShortName: string;
  clubImageUrl?: string;
  playerName: string;
  goals: string;
};

export type RankingRefreshData = {
  refreshIntervalSeconds: number;
};
