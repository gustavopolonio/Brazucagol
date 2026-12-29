"use client";

import { useRef, useState } from "react";

import type { ActionFeedback } from "@/lib/transfer-messages";

type ServerAction = {
  feedback: ActionFeedback | null;
  /** Does nothing while another action is running. If `action` or `refresh` throws, the screen is unlocked anyway. */
  run: (actionId: string, action: () => Promise<ActionFeedback>) => void;
  /** Nothing else can be sent until the server answered and the screen was updated. */
  runningActionId: string | null;
};

/** Runs one action of the player at a time, and then `refresh`, because after an error too the data may be old. */
export function useServerAction(refresh: () => Promise<void>): ServerAction {
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const [runningActionId, setRunningActionId] = useState<string | null>(null);
  // The state changes only in the next render, too late for the second click of a double click.
  const isRunningRef = useRef(false);

  async function runAndRefresh(actionId: string, action: () => Promise<ActionFeedback>) {
    if (isRunningRef.current) {
      return;
    }

    isRunningRef.current = true;
    setRunningActionId(actionId);
    setFeedback(null);

    try {
      setFeedback(await action());
      await refresh();
    } finally {
      // Whatever happens, the screen must not stay locked.
      isRunningRef.current = false;
      setRunningActionId(null);
    }
  }

  return {
    feedback,
    run: (actionId, action) => void runAndRefresh(actionId, action),
    runningActionId,
  };
}
