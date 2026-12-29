import type { Transaction } from "@/lib/drizzle";
import { countFinishedRoundDaysSince } from "@/repositories/matchRepository";
import { getLastPenaltyAttemptRoundDate } from "@/repositories/playerRoundStatsRepository";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

// Counted in days that had a round, not in calendar days.
const PRESIDENT_INACTIVITY_LIMIT_ROUND_DAYS = 5;

interface IsPlayerInactiveForPresidencyProps {
  db: Transaction | DbClient;
  playerId: string;
  playerCreatedAt: Date;
}

// Single inactivity rule for both removing a president and refusing a presidency candidate.
export async function isPlayerInactiveForPresidency({
  db,
  playerId,
  playerCreatedAt,
}: IsPlayerInactiveForPresidencyProps): Promise<boolean> {
  const lastPenaltyAttemptRoundDate = await getLastPenaltyAttemptRoundDate({ db, playerId });

  // A player who never attempted a penalty is inactive since the player was created.
  const roundDaysWithoutActivity = await countFinishedRoundDaysSince({
    db,
    sinceDate: lastPenaltyAttemptRoundDate ?? playerCreatedAt,
  });

  return roundDaysWithoutActivity >= PRESIDENT_INACTIVITY_LIMIT_ROUND_DAYS;
}
