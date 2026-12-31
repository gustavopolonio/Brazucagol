"use client";

import { createContext, useContext, useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

import { useSession } from "@/lib/auth-client";
import { getAvatarClient } from "@/lib/avatar";
import { getGameSocketClient } from "@/lib/game-socket";
import { getGameStatusClient } from "@/lib/game-status";
import { getGameplayClient } from "@/lib/gameplay";
import { startMessages } from "@/lib/messages";
import { getPlayerProfileClient } from "@/lib/player-profile";
import { LOADING_PLAYER_SESSION, resolvePlayerSession, type PlayerSessionStatus } from "@/lib/player-session";
import { SERVER_URL } from "@/lib/server-url";
import { limitSessionRefusals } from "@/lib/session-refusal";

type PlayerSessionContextValue = {
  reloadSession: () => void;
  status: PlayerSessionStatus;
  /** `null` with mock data and without a session. */
  userId: string | null;
};

const MOCK_SESSION_VALUE: PlayerSessionContextValue = {
  reloadSession: () => {},
  status: "mock",
  userId: null,
};

const PlayerSessionContext = createContext<PlayerSessionContextValue>(MOCK_SESSION_VALUE);

export function usePlayerSession(): PlayerSessionContextValue {
  return useContext(PlayerSessionContext);
}

function subscribeToNothing() {
  return () => {};
}

/**
 * False on the server and in the first render of the browser, which has to match it, and true after that. The
 * session of the browser can be loaded before React hydrates the page, and a screen that already showed the player
 * then would not match the HTML of the server, where the session is always loading.
 */
function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

function ServerSessionProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { data, error, isPending, refetch } = useSession();
  const isHydrated = useIsHydrated();
  const [session, setSession] = useState(LOADING_PLAYER_SESSION);
  const currentSession = resolvePlayerSession(
    session,
    isHydrated ? { data, error, isPending } : { data: null, error: null, isPending: true },
  );
  const { status, userId } = currentSession;

  if (status !== session.status || userId !== session.userId) {
    setSession(currentSession);
  }

  // `SessionGuard` asks for the login when the session is loaded again.
  const handleSessionRefused = useEffectEvent(() => void refetch());

  // The user is a dependency because another account may have logged in, in another tab.
  useEffect(() => {
    if (status !== "ready") {
      return;
    }

    const gameSocketClient = getGameSocketClient();
    const gameplayClient = getGameplayClient();
    const playerProfileClient = getPlayerProfileClient();
    const avatarClient = getAvatarClient();
    const gameStatusClient = getGameStatusClient();
    // Only one for all of them: a session that ended is refused to the profile, the avatar, the chat and the notifications.
    const reportSessionRefusal = limitSessionRefusals(() => handleSessionRefused());
    gameplayClient?.start();
    playerProfileClient?.start({ onSessionRefused: reportSessionRefusal });
    avatarClient?.start({ onSessionRefused: reportSessionRefusal });
    gameStatusClient?.start({ onSessionRefused: reportSessionRefusal });
    const stopMessages = startMessages(reportSessionRefusal);
    gameSocketClient?.connect();

    return () => {
      stopMessages();
      gameplayClient?.stop();
      playerProfileClient?.stop();
      avatarClient?.stop();
      gameStatusClient?.stop();
      gameSocketClient?.disconnect();
    };
  }, [status, userId]);

  const contextValue = useMemo(
    () => ({ reloadSession: () => void refetch(), status, userId }),
    [refetch, status, userId],
  );

  return <PlayerSessionContext value={contextValue}>{children}</PlayerSessionContext>;
}

/** Keeps the game socket connected, and the stores updated, while there is a session with a player. */
export function PlayerSessionProvider({ children }: Readonly<{ children: ReactNode }>) {
  if (!SERVER_URL) {
    return children;
  }

  return <ServerSessionProvider>{children}</ServerSessionProvider>;
}
