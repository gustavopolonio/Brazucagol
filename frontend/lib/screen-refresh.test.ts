import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import { startScreenRefresh } from "./screen-refresh.ts";
import type { GameSocketClient } from "./socket-client.ts";

const { setConnection } = useSocketConnectionStore.getState();

function startTestRefresh() {
  const listeners = new Set<() => void>();
  let refreshCount = 0;
  const socketClient = {
    on: (eventName: string, listener: () => void) => {
      assert.equal(eventName, "news:published");
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as Pick<GameSocketClient, "on">;

  const stop = startScreenRefresh({
    listen: (listeningClient, onChange) => listeningClient.on("news:published", onChange),
    refresh: () => {
      refreshCount += 1;
    },
    socketClient,
  });

  return {
    getRefreshCount: () => refreshCount,
    listeners,
    sendEvent: () => listeners.forEach((listener) => listener()),
    stop,
  };
}

beforeEach(() => setConnection("disconnected"));

test("refreshes after each event", () => {
  const { getRefreshCount, sendEvent, stop } = startTestRefresh();
  assert.equal(getRefreshCount(), 0);

  sendEvent();
  sendEvent();
  assert.equal(getRefreshCount(), 2);
  stop();
});

test("refreshes when the socket connects, and not in the other changes of the connection", () => {
  const { getRefreshCount, stop } = startTestRefresh();

  setConnection("connecting");
  assert.equal(getRefreshCount(), 0);
  setConnection("connected");
  assert.equal(getRefreshCount(), 1);
  setConnection("connected");
  setConnection("connecting", "connection_lost");
  assert.equal(getRefreshCount(), 1);
  setConnection("connected");
  assert.equal(getRefreshCount(), 2);
  stop();
});

test("does nothing after it stops", () => {
  const { getRefreshCount, listeners, stop } = startTestRefresh();
  stop();
  setConnection("connected");

  assert.equal(listeners.size, 0);
  assert.equal(getRefreshCount(), 0);
});

test("does nothing with mock data", () => {
  startScreenRefresh({
    listen: () => assert.fail("there is no socket"),
    refresh: () => assert.fail("there is no server"),
    socketClient: null,
  })();
  setConnection("connected");
});
