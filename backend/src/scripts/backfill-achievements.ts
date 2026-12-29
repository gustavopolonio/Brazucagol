import { redisClient } from "@/lib/redis";
import { syncAchievements } from "@/services/achievements";
import { backfillAchievements } from "@/services/achievementsBackfill";

// Unlocks the achievements that existing players already earned. Safe to run more than once.
// Use --silent to skip the player notifications.
async function runBackfillAchievements() {
  const isSilent = process.argv.includes("--silent");

  await syncAchievements();

  const { checkedPlayersCount, unlockedAchievementsCount } = await backfillAchievements({
    shouldNotify: !isSilent,
  });

  console.log(
    `Achievements backfill finished. checkedPlayersCount=${checkedPlayersCount} unlockedAchievementsCount=${unlockedAchievementsCount} silent=${isSilent}`
  );

  if (!isSilent) {
    // Waits for the realtime notifications still being published.
    await redisClient.quit();
  }
}

runBackfillAchievements()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Achievements backfill failed:", error);
    process.exit(1);
  });
