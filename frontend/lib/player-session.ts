/**
 * - `mock`: no `NEXT_PUBLIC_SERVER_URL`, the screens use mock data and need no session.
 * - `unavailable`: the session could not be loaded, for example because the API did not respond.
 * - `ready`: logged in, with a player.
 */
export type PlayerSessionStatus = "loading" | "loggedOut" | "mock" | "ready" | "unavailable" | "withoutPlayer";

export type PlayerSession = {
  /** Only to decide what to show: the API checks every request of the administration by itself. */
  isAdmin: boolean;
  status: PlayerSessionStatus;
  userId: string | null;
};

type SessionQuery = {
  data: { user: { hasPlayer?: boolean | null; id: string; role?: string | null } } | null;
  error: unknown;
  isPending: boolean;
};

/** The `users.role` that `backend/src/lib/authorization.ts` lets into the administration, and keeps out of the game. */
const ADMIN_ROLE = "admin";

export const LOADING_PLAYER_SESSION: PlayerSession = { isAdmin: false, status: "loading", userId: null };

/**
 * `useSession` loads the session again when the tab gets the focus, and has no data while it does or when
 * it fails. The last known session is kept then, so that a player is not taken out of the game.
 */
export function resolvePlayerSession(
  previousSession: PlayerSession,
  { data, error, isPending }: SessionQuery,
): PlayerSession {
  if (data) {
    return {
      isAdmin: data.user.role === ADMIN_ROLE,
      status: data.user.hasPlayer ? "ready" : "withoutPlayer",
      userId: data.user.id,
    };
  }

  if (!isPending && !error) {
    return { isAdmin: false, status: "loggedOut", userId: null };
  }

  if (previousSession.status !== "loading" && previousSession.status !== "unavailable") {
    return previousSession;
  }

  return { isAdmin: false, status: isPending ? "loading" : "unavailable", userId: null };
}
