import { db } from "@/lib/drizzle";
import { deleteUnusedClubsByNames, upsertClubsByName } from "@/repositories/clubRepository";
import { brazilianClubs } from "@/scripts/data/brazilianClubs";
import { clubKits } from "@/scripts/data/clubKits";
import { fictionalClubNames } from "@/scripts/data/fictionalClubs";

async function seedClubs() {
  console.log("Seeding clubs...");

  await db.transaction(async (transaction) => {
    const upsertedClubs = await upsertClubsByName({
      db: transaction,
      // The division is not a club column: the league bootstrap assigns it.
      clubs: brazilianClubs.map((club) => ({
        name: club.name,
        stadium: club.stadium,
        city: club.city,
        region: club.state,
        logoUrl: club.logoUrl,
        primaryColor: club.primaryColor,
        secondaryColor: club.secondaryColor,
        // The clubs without one in the file have none in the database either.
        kit: clubKits[club.name]?.kit ?? null,
      })),
    });
    const insertedCount = upsertedClubs.filter((club) => club.wasInserted).length;
    const updatedCount = upsertedClubs.length - insertedCount;
    const unchangedCount = brazilianClubs.length - upsertedClubs.length;

    console.log(
      `${brazilianClubs.length} clubs: ${insertedCount} inserted, ${updatedCount} updated, ${unchangedCount} unchanged.`
    );

    const { deletedClubNames, keptClubNames } = await deleteUnusedClubsByNames({
      db: transaction,
      clubNames: fictionalClubNames,
    });

    console.log(`${deletedClubNames.length} unused fictional clubs removed.`);

    if (keptClubNames.length > 0) {
      console.log(
        `${keptClubNames.length} fictional clubs kept (they have members, matches or competitions): ${keptClubNames.join(", ")}`
      );
    }
  });
}

seedClubs()
  .then(() => {
    console.log("Club seed finished.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Club seed failed:", error);
    process.exit(1);
  });
