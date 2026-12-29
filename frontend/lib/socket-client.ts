import type { Socket } from "socket.io-client";

import type { SocketConnectionError, SocketConnectionStatus } from "../stores/socketConnectionStore.ts";
import { startHeartbeat, type Heartbeat } from "./heartbeat.ts";
import type { ClientToServerEvents, ServerToClientEvents } from "./socket-events.ts";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** `unknown` is a session that could not be checked, for example because the API did not respond. */
export type SessionCheck = "invalid" | "unknown" | "valid";

type CreateGameSocketClientOptions = {
  /** Asks the API for the current session: only a session with a player may connect. */
  checkSession: () => Promise<SessionCheck>;
  createSocket: () => GameSocket;
  setConnection: (status: SocketConnectionStatus, lastError?: SocketConnectionError | null) => void;
};

/** After the last one, the last delay is repeated: a player that stays rejected scores no auto goals. */
const REJECTION_RETRY_DELAYS_MILLISECONDS = [2_000, 10_000, 30_000, 60_000];

/** A connection that lasted this long was accepted, so a later rejection starts again from the first delay. */
const ACCEPTED_CONNECTION_MILLISECONDS = 30_000;

/**
 * Keeps one socket connected between `connect()` and `disconnect()`.
 *
 * Network failures are retried by socket.io itself. It gives up when the server closes the connection, so
 * that case is retried here, always after checking the session again.
 */
export function createGameSocketClient({
  checkSession,
  createSocket,
  setConnection,
}: CreateGameSocketClientOptions) {
  let socket: GameSocket | null = null;
  let heartbeat: Heartbeat | null = null;
  let isConnectionWanted = false;
  let connectedTimestamp: number | null = null;
  let rejectionCount = 0;
  let rejectionRetryTimer: ReturnType<typeof setTimeout> | null = null;
  // Changes on every `connect()` and `disconnect()`, to ignore session checks that finish after them.
  let connectionCycle = 0;

  function sendHeartbeatIfLate() {
    heartbeat?.sendIfLate();
  }

  function handleVisibilityChange() {
    if (document.visibilityState === "visible") {
      sendHeartbeatIfLate();
    }
  }

  function stopHeartbeat() {
    heartbeat?.stop();
    heartbeat = null;

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
  }

  function stopRejectionRetry() {
    if (rejectionRetryTimer) {
      clearTimeout(rejectionRetryTimer);
      rejectionRetryTimer = null;
    }
  }

  function scheduleRejectionRetry() {
    const lastDelayIndex = REJECTION_RETRY_DELAYS_MILLISECONDS.length - 1;
    const delay = REJECTION_RETRY_DELAYS_MILLISECONDS[Math.min(rejectionCount, lastDelayIndex)];

    rejectionCount += 1;
    stopRejectionRetry();
    rejectionRetryTimer = setTimeout(() => void retryAfterRejection(), delay);
  }

  async function retryAfterRejection() {
    const checkedCycle = connectionCycle;
    const sessionCheck = await checkSession().catch((): SessionCheck => "unknown");

    if (checkedCycle !== connectionCycle) {
      return;
    }

    if (sessionCheck === "valid") {
      setConnection("connecting");
      socket?.connect();
    } else if (sessionCheck === "unknown") {
      scheduleRejectionRetry();
    }
  }

  function handleRejection() {
    if (connectedTimestamp !== null && Date.now() - connectedTimestamp >= ACCEPTED_CONNECTION_MILLISECONDS) {
      rejectionCount = 0;
    }

    setConnection("rejected", "rejected_by_server");
    scheduleRejectionRetry();
  }

  function handleConnect() {
    if (!isConnectionWanted) {
      return;
    }

    stopHeartbeat();
    heartbeat = startHeartbeat(() => void emit("heartbeat"));
    connectedTimestamp = Date.now();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    setConnection("connected");
  }

  function handleDisconnect(reason: Socket.DisconnectReason) {
    stopHeartbeat();

    if (!isConnectionWanted) {
      return;
    }

    if (reason === "io server disconnect") {
      handleRejection();
    } else {
      setConnection("connecting", "connection_lost");
    }
  }

  function handleConnectError() {
    if (!isConnectionWanted || !socket) {
      return;
    }

    // Not active: the server answered and refused, so socket.io does not try again.
    if (socket.active) {
      setConnection("connecting", "server_unreachable");
    } else {
      handleRejection();
    }
  }

  function getSocket(): GameSocket {
    if (!socket) {
      socket = createSocket();
      socket.on("connect", handleConnect);
      socket.on("disconnect", handleDisconnect);
      socket.on("connect_error", handleConnectError);
      // Server pings (every ~25 s) arrive on time in hidden tabs, where timers can run once a minute.
      socket.io.on("ping", sendHeartbeatIfLate);
    }

    return socket;
  }

  function connect(): void {
    if (isConnectionWanted) {
      return;
    }

    isConnectionWanted = true;
    connectionCycle += 1;
    connectedTimestamp = null;
    rejectionCount = 0;
    setConnection("connecting");
    getSocket().connect();
  }

  function disconnect(): void {
    isConnectionWanted = false;
    connectionCycle += 1;
    stopRejectionRetry();
    stopHeartbeat();
    socket?.disconnect();
    setConnection("disconnected");
  }

  /**
   * Returns false, and sends nothing, when the socket is not connected. socket.io would keep the event and
   * send it after reconnecting, which is wrong for a kick or a heartbeat.
   */
  function emit<EventName extends keyof ClientToServerEvents>(
    eventName: EventName,
    ...payload: Parameters<ClientToServerEvents[EventName]>
  ): boolean {
    if (!socket?.connected) {
      return false;
    }

    socket.emit(eventName, ...payload);
    return true;
  }

  function off<EventName extends keyof ServerToClientEvents>(
    eventName: EventName,
    listener: ServerToClientEvents[EventName],
  ): void {
    const listeningSocket: Socket = getSocket();
    listeningSocket.off<string>(eventName, listener);
  }

  /** Can be called before connecting. Returns the function that removes the listener. */
  function on<EventName extends keyof ServerToClientEvents>(
    eventName: EventName,
    listener: ServerToClientEvents[EventName],
  ): () => void {
    const listeningSocket: Socket = getSocket();
    listeningSocket.on<string>(eventName, listener);

    return () => off(eventName, listener);
  }

  return { connect, disconnect, emit, off, on };
}

export type GameSocketClient = ReturnType<typeof createGameSocketClient>;
