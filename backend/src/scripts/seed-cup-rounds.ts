import { db } from "@/lib/drizzle";
import { seedCupRounds } from "@/services/cup/rounds";

async function runSeedCupRounds() {
  console.log("Seeding cup rounds...");

  const roundsCount = await seedCupRounds({ db });

  console.log(`Inserted ${roundsCount} cup rounds (existing rows skipped).`);
}

runSeedCupRounds()
  .then(() => {
    console.log("Cup rounds seed finished.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Cup rounds seed failed:", error);
    process.exit(1);
  });
