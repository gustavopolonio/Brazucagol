export type ClubBadgeData = {
  id: number;
  name: string;
  shortName: string;
  imageUrl?: string;
};

export type MenuItem = {
  label: string;
  href?: string;
};

export type AccountOption = {
  label: string;
  href?: string;
  iconName: "mail" | "user" | "arrow-left-right" | "backpack" | "settings";
  primaryColor: string;
  secondaryColor: string;
  unreadCount?: number;
};

export type ActionButtonData = {
  id: "auto" | "penalty" | "freeKick" | "trail";
  label: string;
  primaryColor: string;
  secondaryColor: string;
  cooldownRemainingSeconds: number;
  cooldownTotalSeconds: number;
};

export type HeaderPanelData = {
  teamName: string;
  teamLeague: string;
  levelLabel: string;
  currentGoals: number;
  nextLevelGoalsRequired: number;
  teamBadge: {
    shortName: string;
    imageUrl?: string;
  };
  profileStats: string[];
};

export type TopBarData = {
  searchPlaceholder: string;
  currentRoundLabel: string;
  onlineCount: string;
  countdown: string;
  currentSeasonLabel: string;
  playerName: string;
  clubPrimaryColor: string;
  clubSecondaryColor: string;
  logoutLabel: string;
};
