"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { useSession } from "@/lib/auth-client";
import { getGameSocketClient } from "@/lib/game-socket";
import { LOADING_PLAYER_SESSION, resolvePlayerSession, type PlayerSessionStatus } from "@/lib/player-session";
import { SERVER_URL } from "@/lib/server-url";

type PlayerSessionContextValue = {
  reloadSession: () => void;
  status: PlayerSessionStatus;
};

const MOCK_SESSION_VALUE: PlayerSessionContextValue = { reloadSession: () => {}, status: "mock" };

const PlayerSessionContext = createContext<PlayerSessionContextValue>(MOCK_SESSION_VALUE);

export function usePlayerSession(): PlayerSessionContextValue {
  return useContext(PlayerSessionContext);
}

function ServerSessionProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { data, error, isPending, refetch } = useSession();
  const [session, setSession] = useState(LOADING_PLAYER_SESSION);
  const currentSession = resolvePlayerSession(session, { data, error, isPending });
  const { status, userId } = currentSession;

  if (status !== session.status || userId !== session.userId) {
    setSession(currentSession);
  }

  // The user is a dependency because another account may have logged in, in another tab.
  useEffect(() => {
    if (status !== "ready") {
      return;
    }

    const gameSocketClient = getGameSocketClient();
    gameSocketClient?.connect();

    return () => gameSocketClient?.disconnect();
  }, [status, userId]);

  const contextValue = useMemo(
    () => ({ reloadSession: () => void refetch(), status }),
    [refetch, status],
  );

  return <PlayerSessionContext value={contextValue}>{children}</PlayerSessionContext>;
}

/** Keeps the game socket connected while there is a session with a player. */
export function PlayerSessionProvider({ children }: Readonly<{ children: ReactNode }>) {
  if (!SERVER_URL) {
    return children;
  }

  return <ServerSessionProvider>{children}</ServerSessionProvider>;
}
