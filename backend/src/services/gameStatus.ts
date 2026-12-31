import { db } from "@/lib/drizzle";
import { getCurrentSeason } from "@/repositories/seasonRepository";
import { getCurrentRound } from "@/services/currentRound";

// What every screen shows about the game now. The clients count down to startsAt or endsAt from serverTime,
// because the clock of a device can be wrong.
export async function getGameStatus() {
  const [currentRound, currentSeason] = await Promise.all([
    getCurrentRound(),
    getCurrentSeason({ db, now: new Date() }),
  ]);
  // The one of the round, so that both are always of the same season
  const season = currentRound?.season ?? currentSeason;

  return {
    season: season && { id: season.id, name: season.name },
    round: currentRound && {
      number: currentRound.number,
      status: currentRound.status,
      startsAt: currentRound.startsAt,
      endsAt: currentRound.endsAt,
    },
    // Read last, to be as close as possible to when the client receives it
    serverTime: new Date(),
  };
}
