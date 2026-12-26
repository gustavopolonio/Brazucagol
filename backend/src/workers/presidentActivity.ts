import { env } from "@/env";
import { db } from "@/lib/drizzle";
import {
  listActivePresidents,
  type ActivePresidentTenureRow,
} from "@/repositories/clubMembersRepository";
import { countFinishedRoundDaysSince } from "@/repositories/matchRepository";
import { getLastPenaltyAttemptRoundDate } from "@/repositories/playerRoundStatsRepository";
import { removeInactivePresident } from "@/services/clubPresidency";

// Both limits are counted in days that had a round, not in calendar days.
const PRESIDENT_INACTIVITY_LIMIT_ROUND_DAYS = 5;
const PRESIDENT_APPOINTMENT_GRACE_ROUND_DAYS = 1;
const INACTIVE_PRESIDENT_REASON = "inactive_president_no_penalty_attempt";

async function processPresidentActivity({
  playerId,
  clubId,
  appointedAt,
  playerCreatedAt,
}: ActivePresidentTenureRow): Promise<void> {
  const roundDaysSinceAppointment = await countFinishedRoundDaysSince({
    db,
    sinceDate: appointedAt,
  });

  if (roundDaysSinceAppointment < PRESIDENT_APPOINTMENT_GRACE_ROUND_DAYS) {
    return;
  }

  const lastPenaltyAttemptRoundDate = await getLastPenaltyAttemptRoundDate({ db, playerId });

  // A player who never attempted a penalty is inactive since the player was created.
  const roundDaysWithoutActivity = await countFinishedRoundDaysSince({
    db,
    sinceDate: lastPenaltyAttemptRoundDate ?? playerCreatedAt,
  });

  if (roundDaysWithoutActivity < PRESIDENT_INACTIVITY_LIMIT_ROUND_DAYS) {
    return;
  }

  await removeInactivePresident(playerId, clubId, INACTIVE_PRESIDENT_REASON);
}

export async function runPresidentActivityWorkerOnce(): Promise<void> {
  const activePresidents = await listActivePresidents({ db });

  for (const activePresident of activePresidents) {
    try {
      await processPresidentActivity(activePresident);
    } catch (error) {
      console.error(
        `President activity check failed for club ${activePresident.clubId} and player ${activePresident.playerId}`,
        error
      );
    }
  }
}

interface StartPresidentActivityWorkerProps {
  intervalMilliseconds?: number;
}

export function startPresidentActivityWorker({
  intervalMilliseconds = env.PRESIDENT_ACTIVITY_WORKER_INTERVAL_MS,
}: StartPresidentActivityWorkerProps = {}) {
  const runTick = async () => {
    try {
      await runPresidentActivityWorkerOnce();
    } catch (error) {
      console.error("President activity worker tick failed", error);
    }
  };

  void runTick();

  return setInterval(() => {
    void runTick();
  }, intervalMilliseconds);
}

startPresidentActivityWorker();
