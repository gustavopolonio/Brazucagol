import { redisClient } from "@/lib/redis";
import { NEWS_PUBLISHED_CHANNEL } from "@/redis/keys/news";
import { emitToAuthenticatedPlayers } from "@/sockets/emitter";
import { type NewsPublishedEvent } from "@/types/news.types";

export function startNewsPublishedSubscriber() {
  const subscriber = redisClient.duplicate();

  subscriber.on("message", (channel, message) => {
    if (channel !== NEWS_PUBLISHED_CHANNEL) return;

    try {
      const event = JSON.parse(message) as NewsPublishedEvent;

      emitToAuthenticatedPlayers("news:published", event);
    } catch (error) {
      console.warn("Failed to process news published message", error);
    }
  });

  subscriber.subscribe(NEWS_PUBLISHED_CHANNEL).catch((error) => {
    console.warn("Failed to subscribe to news published channel", error);
  });
}
