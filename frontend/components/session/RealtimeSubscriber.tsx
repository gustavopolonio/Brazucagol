"use client";

import { useEffect } from "react";

import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { getGameSocketClient } from "@/lib/game-socket";
import { startRealtimeSubscription } from "@/lib/realtime-subscription";

/**
 * The only place that listens to the online players count and the leaderboards: render it once.
 * The components read them from `stores/realtimeStore.ts`.
 */
export function RealtimeSubscriber() {
  const { status } = usePlayerSession();

  useEffect(() => {
    const gameSocketClient = status === "ready" ? getGameSocketClient() : null;

    return gameSocketClient ? startRealtimeSubscription(gameSocketClient) : undefined;
  }, [status]);

  return null;
}
