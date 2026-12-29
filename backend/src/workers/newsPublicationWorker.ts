import { env } from "@/env";
import { announcePublishedNewsPosts } from "@/services/newsPublication";

interface StartNewsPublicationWorkerProps {
  intervalMilliseconds?: number;
}

// Announces scheduled posts when their time arrives. Visibility does not depend on this worker: the
// public routes compare `publishedAt` with the current time.
export function startNewsPublicationWorker({
  intervalMilliseconds = env.NEWS_PUBLICATION_WORKER_INTERVAL_MS,
}: StartNewsPublicationWorkerProps = {}) {
  const runTick = async () => {
    try {
      await announcePublishedNewsPosts();
    } catch (error) {
      console.error("News publication worker tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startNewsPublicationWorker();
