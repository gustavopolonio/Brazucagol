import {
  clearGameplayPresence,
  refreshGameplayPresence,
  startGameplayPresence,
} from "@/services/gameplayPresenceStore";
import { disconnectPlayerSockets } from "@/sockets/emitter";

export async function handleGameplaySocketConnected(playerId: string) {
  await startGameplayPresence(playerId);
}

export async function handleGameplaySocketHeartbeat(playerId: string): Promise<void> {
  await refreshGameplayPresence(playerId);
}

export async function endGameplayOnLogout(playerId: string): Promise<void> {
  // The sockets are disconnected before waiting for Redis: a heartbeat received during that wait would
  // restore the presence that is being cleared.
  const clearPresencePromise = clearGameplayPresence(playerId);
  disconnectPlayerSockets(playerId);
  await clearPresencePromise;
}

export function handleGameplaySocketDisconnected() {
  // Presence relies on Redis TTL; no immediate action on disconnect.
}
