import { Socket } from "socket.io";
import { attemptGoalAction } from "@/services/goalScoringService";
import { handleGameplaySocketHeartbeat } from "@/services/gameplayPresence";
import { GoalActionType } from "@/types/goal.types";
import { syncPlayerClubChatRoom } from "@/sockets/chatRooms";
import { syncPlayerClubRoom } from "@/sockets/clubRooms";
import { emitToPlayer } from "@/sockets/emitter";

const ALLOWED_ACTION_TYPES: GoalActionType[] = ["penalty", "free_kick", "trail"];

type AttemptGoalPayload = {
  matchId: string;
  actionType: GoalActionType;
};

// Only the requesting socket is waiting for this reply, so the player's other tabs are not notified.
function emitGoalError(socket: Socket): void {
  socket.emit("goal_result", { status: "error" });
}

export function registerGameplayHandlers(socket: Socket): void {
  socket.on("heartbeat", async () => {
    const playerId = socket.data.playerId;

    if (!playerId) {
      return;
    }

    try {
      await Promise.all([
        handleGameplaySocketHeartbeat(playerId),
        syncPlayerClubChatRoom(playerId),
        syncPlayerClubRoom(playerId),
      ]);
    } catch (error) {
      console.error("Failed to process heartbeat", { socketId: socket.id, playerId }, error);
    }
  });

  socket.on("attempt_goal", async (payload: AttemptGoalPayload) => {
    const playerId = socket.data.playerId;

    if (!playerId) {
      return;
    }

    if (!payload?.matchId || !ALLOWED_ACTION_TYPES.includes(payload.actionType)) {
      emitGoalError(socket);
      return;
    }

    try {
      const result = await attemptGoalAction({
        playerId,
        matchId: payload.matchId,
        actionType: payload.actionType,
      });

      emitToPlayer(playerId, "goal_result", result);
    } catch (error) {
      console.error(
        "Failed to process goal attempt",
        {
          socketId: socket.id,
          playerId,
          matchId: payload.matchId,
          actionType: payload.actionType,
        },
        error
      );
      emitGoalError(socket);
    }
  });
}
