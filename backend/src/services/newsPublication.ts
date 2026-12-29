import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { NEWS_PUBLISHED_CHANNEL } from "@/redis/keys/news";
import {
  claimNewsPostsToAnnounce,
  releaseNewsPostToAnnounce,
  type NewsPostToAnnounceRow,
} from "@/repositories/newsRepository";
import { type NewsPublishedEvent } from "@/types/news.types";

async function publishNewsPublishedEvent(
  newsPost: NewsPostToAnnounceRow,
  claimedAt: Date
): Promise<void> {
  const event: NewsPublishedEvent = {
    id: newsPost.id,
    title: newsPost.title,
    summary: newsPost.summary,
    publishedAt: newsPost.publishedAt.toISOString(),
  };

  try {
    const subscribersCount = await redisClient.publish(
      NEWS_PUBLISHED_CHANNEL,
      JSON.stringify(event)
    );

    if (subscribersCount === 0) {
      throw new Error("No API process is subscribed to the news channel.");
    }
  } catch (error) {
    console.error(`[news] failed to publish event newsId=${newsPost.id}`, error);
    // The next worker tick tries again.
    await releaseNewsPostToAnnounce({ db, newsId: newsPost.id, claimedAt });
  }
}

// Sends the event of every published post that did not have it sent yet. Called by the API right after
// an admin saves a post, and by the worker for the posts whose scheduled time arrived.
export async function announcePublishedNewsPosts(): Promise<void> {
  const currentDate = new Date();
  const newsPostsToAnnounce = await claimNewsPostsToAnnounce({ db, currentDate });

  await Promise.all(
    newsPostsToAnnounce.map((newsPost) => publishNewsPublishedEvent(newsPost, currentDate))
  );
}
