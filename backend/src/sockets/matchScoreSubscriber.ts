import { setTimeout as wait } from "node:timers/promises";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { MATCH_SCORE_UPDATED_CHANNEL } from "@/redis/keys/match";
import { getMatchById } from "@/repositories/matchRepository";
import { buildClubRoomName } from "@/sockets/clubRooms";
import { getSocketServer } from "@/sockets/socketServer";

const MATCH_SCORE_BROADCAST_INTERVAL_MS = 1000;

const broadcastingMatchIds = new Set<string>();
const matchIdsWithNewGoals = new Set<string>();

async function broadcastMatchScore(matchId: string): Promise<void> {
  try {
    // Goals come from different processes and their messages can arrive out of order, so the score is
    // read from the database instead of being sent in the message.
    const match = await getMatchById({ db, matchId });

    if (!match?.clubHomeId || !match.clubAwayId) {
      return;
    }

    getSocketServer()
      .to([buildClubRoomName(match.clubHomeId), buildClubRoomName(match.clubAwayId)])
      .emit("match:score_updated", {
        matchId: match.id,
        homeClubId: match.clubHomeId,
        awayClubId: match.clubAwayId,
        homeScore: match.homeGoals,
        awayScore: match.awayGoals,
        updatedAt: new Date().toISOString(),
      });
  } catch (error) {
    console.warn(`Failed to broadcast score of match ${matchId}`, error);
  }
}

// The first goal is sent at once. Goals during the interval are merged into one later broadcast.
async function requestMatchScoreBroadcast(matchId: string): Promise<void> {
  matchIdsWithNewGoals.add(matchId);

  if (broadcastingMatchIds.has(matchId)) {
    return;
  }

  broadcastingMatchIds.add(matchId);

  while (matchIdsWithNewGoals.delete(matchId)) {
    await broadcastMatchScore(matchId);
    await wait(MATCH_SCORE_BROADCAST_INTERVAL_MS);
  }

  broadcastingMatchIds.delete(matchId);
}

export function startMatchScoreSubscriber() {
  const subscriber = redisClient.duplicate();

  subscriber.on("error", (error) => {
    console.error("Match score subscriber Redis connection error", error);
  });

  subscriber.on("message", (channel, message) => {
    if (channel !== MATCH_SCORE_UPDATED_CHANNEL) return;

    try {
      const payload = JSON.parse(message) as { matchId?: string };

      if (!payload?.matchId) {
        return;
      }

      void requestMatchScoreBroadcast(payload.matchId);
    } catch (error) {
      console.warn("Failed to process match score message", error);
    }
  });

  subscriber.subscribe(MATCH_SCORE_UPDATED_CHANNEL).catch((error) => {
    console.warn("Failed to subscribe to match score channel", error);
  });
}
