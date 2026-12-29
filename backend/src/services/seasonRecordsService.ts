import { Transaction } from "@/lib/drizzle";
import {
  clearSeasonRecordHolders,
  createSeasonRecordIfMissing,
  getSeasonRecordForUpdate,
  updateSeasonRecordValue,
} from "@/repositories/seasonRecordsRepository";
import { addManyRecordHolders } from "@/repositories/seasonRecordHoldersRepository";
import { LeaderboardSnapshot } from "@/types/leaderboard.types";
import { type SeasonRecordType } from "@/db/schema";

type SnapshotLeaders = {
  recordValue: number;
  playerIds: string[];
};

function resolveSnapshotLeaders(
  leaderboardSnapshot: LeaderboardSnapshot | null
): SnapshotLeaders | null {
  if (!leaderboardSnapshot || leaderboardSnapshot.length === 0) {
    return null;
  }

  let topScore = Number.NEGATIVE_INFINITY;

  for (const entry of leaderboardSnapshot) {
    if (!Number.isFinite(entry.goals)) continue;
    if (entry.goals > topScore) {
      topScore = entry.goals;
    }
  }

  if (!Number.isFinite(topScore)) {
    return null;
  }

  const playerIds = Array.from(
    new Set(
      leaderboardSnapshot
        .filter((entry) => entry.goals === topScore)
        .map((entry) => entry.playerId)
        .filter((playerId) => playerId.length > 0)
    )
  );

  if (playerIds.length === 0) {
    return null;
  }

  return {
    recordValue: topScore,
    playerIds,
  };
}

interface CheckAndUpdateSeasonRecordByTypeProps {
  // A transaction is required so readers never see a new record value with the old holders.
  db: Transaction;
  seasonId: string;
  leaderboardSnapshot: LeaderboardSnapshot | null;
}

interface CheckAndUpdateSeasonRecordProps extends CheckAndUpdateSeasonRecordByTypeProps {
  type: SeasonRecordType;
}

async function checkAndUpdateSeasonRecord({
  db,
  seasonId,
  type,
  leaderboardSnapshot,
}: CheckAndUpdateSeasonRecordProps): Promise<void> {
  const snapshotLeaders = resolveSnapshotLeaders(leaderboardSnapshot);

  if (!snapshotLeaders) {
    return;
  }

  // The snapshot worker and the round finish can check the same record at the same time. The row
  // lock makes them take turns, so a lower value never overwrites a higher one.
  await createSeasonRecordIfMissing({
    db,
    seasonId,
    type,
    recordValue: snapshotLeaders.recordValue,
  });

  const existingRecord = await getSeasonRecordForUpdate({ db, seasonId, type });

  if (!existingRecord) {
    throw new Error(`Season record not found seasonId=${seasonId} type=${type}.`);
  }

  if (snapshotLeaders.recordValue > existingRecord.recordValue) {
    await updateSeasonRecordValue({
      db,
      recordId: existingRecord.id,
      newValue: snapshotLeaders.recordValue,
    });

    await clearSeasonRecordHolders({
      db,
      recordId: existingRecord.id,
    });

    await addManyRecordHolders({
      db,
      recordId: existingRecord.id,
      playerIds: snapshotLeaders.playerIds,
    });

    return;
  }

  if (snapshotLeaders.recordValue === existingRecord.recordValue) {
    await addManyRecordHolders({
      db,
      recordId: existingRecord.id,
      playerIds: snapshotLeaders.playerIds,
    });
  }
}

export async function checkAndUpdateHourSeasonRecord({
  db,
  seasonId,
  leaderboardSnapshot,
}: CheckAndUpdateSeasonRecordByTypeProps): Promise<void> {
  await checkAndUpdateSeasonRecord({ db, seasonId, type: "hour_goals", leaderboardSnapshot });
}

export async function checkAndUpdateRoundSeasonRecord({
  db,
  seasonId,
  leaderboardSnapshot,
}: CheckAndUpdateSeasonRecordByTypeProps): Promise<void> {
  await checkAndUpdateSeasonRecord({ db, seasonId, type: "round_goals", leaderboardSnapshot });
}
