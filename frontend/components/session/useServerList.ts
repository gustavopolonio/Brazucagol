"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { getServerListFailure, type ServerList } from "@/lib/server-list";

/** Loads the list when the screen opens. `loadItems` must not change between renders. */
export function useServerList<Item>(
  loadItems: (signal: AbortSignal) => Promise<Item[]>,
  failureMessage: string,
): { list: ServerList<Item>; reload: () => void } {
  const { reloadSession } = usePlayerSession();
  const [list, setList] = useState<ServerList<Item>>({ status: "loading" });
  const [loadNumber, setLoadNumber] = useState(1);

  const handleFailure = useEffectEvent((error: unknown) => {
    const failure = getServerListFailure(error, failureMessage);
    setList({ failure, status: "failed" });

    if (failure.isSessionRefused) {
      // `SessionGuard` asks for the login when the session is loaded again.
      reloadSession();
    }
  });

  useEffect(() => {
    const abortController = new AbortController();
    const { signal } = abortController;

    loadItems(signal).then(
      (items) => {
        if (!signal.aborted) {
          setList({ items, status: "ready" });
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          handleFailure(error);
        }
      },
    );

    return () => abortController.abort();
  }, [loadItems, loadNumber]);

  return {
    list,
    reload: () => {
      setList({ status: "loading" });
      setLoadNumber((currentLoadNumber) => currentLoadNumber + 1);
    },
  };
}
