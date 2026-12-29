import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import type { GameSocketClient } from "./socket-client.ts";

type SocketClient = Pick<GameSocketClient, "on">;

type StartScreenRefreshOptions = {
  /** Adds the listener of the event that changes the screen, and returns the function that removes it. */
  listen: (socketClient: SocketClient, onChange: () => void) => () => void;
  refresh: () => void;
  /** `null` with mock data. */
  socketClient: SocketClient | null;
};

/**
 * Calls `refresh` after each event, until the returned function is called. Also when the socket connects, because
 * the server does not send again what happened before that.
 */
export function startScreenRefresh({ listen, refresh, socketClient }: StartScreenRefreshOptions): () => void {
  if (!socketClient) {
    return () => {};
  }

  const removeEventListener = listen(socketClient, refresh);
  const removeConnectionListener = useSocketConnectionStore.subscribe(({ status }, previousConnection) => {
    if (status === "connected" && previousConnection.status !== "connected") {
      refresh();
    }
  });

  return () => {
    removeEventListener();
    removeConnectionListener();
  };
}
