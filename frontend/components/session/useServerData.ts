"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { getServerListFailure, type ServerData } from "@/lib/server-list";

/**
 * Like `useServerList`, for data that is not a list and that changes after an action of the player.
 * `loadData` must not change between renders.
 */
export function useServerData<Data>(
  loadData: (signal: AbortSignal) => Promise<Data>,
  failureMessage: string,
): {
  content: ServerData<Data>;
  /** Loads again and keeps the current data on the screen until then. */
  refresh: () => Promise<void>;
  /** Loads again from the "loading" state, for the button that tries again. */
  reload: () => void;
} {
  const { reloadSession } = usePlayerSession();
  const [content, setContent] = useState<ServerData<Data>>({ status: "loading" });
  const abortControllerRef = useRef<AbortController | null>(null);

  const refresh = useCallback((): Promise<void> => {
    abortControllerRef.current?.abort();
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    return loadData(abortController.signal)
      .then(
        (data): ServerData<Data> => ({ data, status: "ready" }),
        (error: unknown): ServerData<Data> => ({
          failure: getServerListFailure(error, failureMessage),
          status: "failed",
        }),
      )
      .then((loadedContent) => {
        if (!abortController.signal.aborted) {
          setContent(loadedContent);
        }
      });
  }, [failureMessage, loadData]);

  useEffect(() => {
    void refresh();

    return () => abortControllerRef.current?.abort();
  }, [refresh]);

  const isSessionRefused = content.status === "failed" && content.failure.isSessionRefused;
  // `SessionGuard` asks for the login when the session is loaded again.
  const handleRefusedSession = useEffectEvent(reloadSession);

  useEffect(() => {
    if (isSessionRefused) {
      handleRefusedSession();
    }
  }, [isSessionRefused]);

  return {
    content,
    refresh,
    reload: () => {
      setContent({ status: "loading" });
      void refresh();
    },
  };
}
