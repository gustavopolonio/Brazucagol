import { ACHIEVEMENTS } from "@/config/achievements";
import { syncAchievements } from "@/services/achievements";

syncAchievements()
  .then(() => {
    console.log(`Achievements seed finished (${ACHIEVEMENTS.length} achievements).`);
    process.exit(0);
  })
  .catch((error) => {
    console.error("Achievements seed failed:", error);
    process.exit(1);
  });
