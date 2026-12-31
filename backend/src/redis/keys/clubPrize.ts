export function buildLeaguePrizesProcessedKey(seasonId: string) {
  return `club_prize:v1:league_processed:${seasonId}`;
}

// v1 was also written for cups without prizes, which would stop the payment of prizes added later.
export function buildCupPrizesProcessedKey(competitionId: string) {
  return `club_prize:v2:cup_processed:${competitionId}`;
}
