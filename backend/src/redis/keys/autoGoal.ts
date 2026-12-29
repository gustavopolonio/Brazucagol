export const AUTO_GOAL_SCORED_CHANNEL = "auto_goal:v1:scored_channel";

export function buildAutoGoalClaimKey(playerId: string) {
  return `auto_goal:v1:claim:${playerId}`;
}
