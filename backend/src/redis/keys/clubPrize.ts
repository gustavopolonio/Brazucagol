export function buildLeaguePrizesProcessedKey(seasonId: string) {
  return `club_prize:v1:league_processed:${seasonId}`;
}

export function buildCupPrizesProcessedKey(competitionId: string) {
  return `club_prize:v1:cup_processed:${competitionId}`;
}
