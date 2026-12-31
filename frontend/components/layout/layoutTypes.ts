import type { ActionAvailability } from "@/lib/action-availability";
import type { GoalActionType } from "@/lib/socket-events";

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
  iconName: "mail" | "user" | "arrow-left-right" | "backpack" | "user-plus" | "share" | "settings";
  primaryColor: string;
  secondaryColor: string;
  unreadCount?: number;
};

export type ActionButtonData = {
  id: GoalActionType;
  label: string;
  primaryColor: string;
  secondaryColor: string;
};

export type ActionButtonState = ActionAvailability & {
  // When the cooldown ends, in the clock of this device. `null` when it is not known.
  cooldownDeadline: number | null;
  // Only to draw the progress around the button.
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
