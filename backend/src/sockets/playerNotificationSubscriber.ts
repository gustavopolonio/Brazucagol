import { redisClient } from "@/lib/redis";
import { PLAYER_NOTIFICATION_CREATED_CHANNEL } from "@/redis/keys/notification";
import { emitToPlayer } from "@/sockets/emitter";

export function startPlayerNotificationSubscriber() {
  // Without a retry limit, the subscription still happens if Redis is down when the API starts.
  const subscriber = redisClient.duplicate({ maxRetriesPerRequest: null });

  subscriber.on("message", (channel, message) => {
    if (channel !== PLAYER_NOTIFICATION_CREATED_CHANNEL) return;

    try {
      const { playerId, notification } = JSON.parse(message) as {
        playerId?: string;
        notification?: unknown;
      };

      if (!playerId || !notification) {
        return;
      }

      emitToPlayer(playerId, "player:notification", notification);
    } catch (error) {
      console.warn("Failed to process player notification message", error);
    }
  });

  subscriber.subscribe(PLAYER_NOTIFICATION_CREATED_CHANNEL).catch((error) => {
    console.warn("Failed to subscribe to player notification channel", error);
  });
}
