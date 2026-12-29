import { signOut } from "@/lib/auth-client";
import { getGameSocketClient } from "@/lib/game-socket";
import { useSocketConnectionStore } from "@/stores/socketConnectionStore";

/** Returns whether the user was logged out. */
export async function logOut(): Promise<boolean> {
  const gameSocketClient = getGameSocketClient();
  const hadConnection = useSocketConnectionStore.getState().status !== "disconnected";

  // Before the request, so that no heartbeat puts the player online again after the API cleared the presence.
  gameSocketClient?.disconnect();

  const isLoggedOut = await signOut().then(({ error }) => !error, () => false);

  if (!isLoggedOut && hadConnection) {
    gameSocketClient?.connect();
  }

  return isLoggedOut;
}
