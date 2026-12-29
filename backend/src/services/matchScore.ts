import { redisClient } from "@/lib/redis";
import { MATCH_SCORE_UPDATED_CHANNEL } from "@/redis/keys/match";

// Call it only after the goal transaction commits: the API process reads the score from the database.
export async function publishMatchScoreUpdated(matchId: string): Promise<void> {
  try {
    await redisClient.publish(MATCH_SCORE_UPDATED_CHANNEL, JSON.stringify({ matchId }));
  } catch (error) {
    console.warn(`Failed to publish score update for match ${matchId}`, error);
  }
}
