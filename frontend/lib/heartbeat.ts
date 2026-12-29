/** The server considers a player offline after 60 s without a heartbeat (`ONLINE_WINDOW_MS`). */
export const HEARTBEAT_INTERVAL_MILLISECONDS = 30_000;

export type Heartbeat = {
  /** Sends a heartbeat now if the timer is late, which happens when the browser slows down hidden tabs. */
  sendIfLate: () => void;
  stop: () => void;
};

export function startHeartbeat(sendHeartbeat: () => void): Heartbeat {
  // The server registers the presence when the socket connects, so the first heartbeat can wait.
  let lastSentTimestamp = Date.now();

  function send() {
    lastSentTimestamp = Date.now();
    sendHeartbeat();
  }

  const timer = setInterval(send, HEARTBEAT_INTERVAL_MILLISECONDS);

  return {
    sendIfLate: () => {
      if (Date.now() - lastSentTimestamp > HEARTBEAT_INTERVAL_MILLISECONDS) {
        send();
      }
    },
    stop: () => clearInterval(timer),
  };
}
