const DAY_IN_SECONDS = 24 * 60 * 60;

// An activation that would leave the player with more active VIP time than this is refused.
export const MAX_ACTIVE_VIP_SECONDS = 21 * DAY_IN_SECONDS;

// The VIPs of the rankings and records expire this long after the player receives them.
export const PLAYER_PRIZE_VIP_LIFETIME_SECONDS = 30 * DAY_IN_SECONDS;
