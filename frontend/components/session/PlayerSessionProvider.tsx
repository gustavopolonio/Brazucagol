"use client";

import { createContext, useContext, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";

import { useSession } from "@/lib/auth-client";
import { getGameSocketClient } from "@/lib/game-socket";
import { getGameplayClient } from "@/lib/gameplay";
import { getPlayerProfileClient } from "@/lib/player-profile";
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

  // The user is logged out when the session is loaded again and it ended.
  const handleSessionRefused = useEffectEvent(() => void refetch());

  // The user is a dependency because another account may have logged in, in another tab.
  useEffect(() => {
    if (status !== "ready") {
      return;
    }

    const gameSocketClient = getGameSocketClient();
    const gameplayClient = getGameplayClient();
    const playerProfileClient = getPlayerProfileClient();
    gameplayClient?.start();
    playerProfileClient?.start({ onSessionRefused: () => handleSessionRefused() });
    gameSocketClient?.connect();

    return () => {
      gameplayClient?.stop();
      playerProfileClient?.stop();
      gameSocketClient?.disconnect();
    };
  }, [status, userId]);

  const contextValue = useMemo(
    () => ({ reloadSession: () => void refetch(), status }),
    [refetch, status],
  );

  return <PlayerSessionContext value={contextValue}>{children}</PlayerSessionContext>;
}

/** Keeps the game socket connected, and the gameplay and player profile stores updated, while there is a session with a player. */
export function PlayerSessionProvider({ children }: Readonly<{ children: ReactNode }>) {
  if (!SERVER_URL) {
    return children;
  }

  return <ServerSessionProvider>{children}</ServerSessionProvider>;
}
