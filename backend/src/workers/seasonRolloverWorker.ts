import { env } from "@/env";
import { db } from "@/lib/drizzle";
import { listSeasonsPendingRollover } from "@/repositories/seasonRepository";
import { rolloverSeason } from "@/services/season/rollover";

export async function runSeasonRolloverWorkerOnce(currentDate: Date = new Date()): Promise<void> {
  const seasonsPendingRollover = await listSeasonsPendingRollover({ db, now: currentDate });

  for (const season of seasonsPendingRollover) {
    try {
      const result = await rolloverSeason(season.id, { currentDate });

      console.log(`[season_rollover] seasonId=${season.id}`, result);
    } catch (error) {
      console.error(`Season rollover failed seasonId=${season.id}`, error);
    }
  }
}

interface StartSeasonRolloverWorkerProps {
  intervalMilliseconds?: number;
}

export function startSeasonRolloverWorker({
  intervalMilliseconds = env.SEASON_ROLLOVER_WORKER_INTERVAL_MS,
}: StartSeasonRolloverWorkerProps = {}) {
  const runTick = async () => {
    try {
      await runSeasonRolloverWorkerOnce();
    } catch (error) {
      console.error("Season rollover worker tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startSeasonRolloverWorker();
