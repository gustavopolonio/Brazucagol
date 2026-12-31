import "@/workers/matchLifecycleWorker";
import "@/workers/autoGoalWorker";
import "@/workers/presenceCleanupWorker";
import "@/workers/leaderboardSnapshotWorker";
import "@/workers/onlinePlayersCountWorker";
import "@/workers/presidentActivity";
import "@/workers/seasonLeaderboardRewardsWorker";
import "@/workers/seasonRolloverWorker";
import "@/workers/transferProposalExpiration";
import "@/workers/newsPublicationWorker";
import "@/workers/paymentReconciliationWorker";
import { syncAchievementsBestEffort } from "@/services/achievements";

void syncAchievementsBestEffort();

console.log("✅ All workers started");
