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
  /** What the API answered, not checked. `null` when nobody is logged in. */
  data: unknown;
  error: unknown;
  isPending: boolean;
};

/** The `users.role` that `backend/src/lib/authorization.ts` lets into the administration, and keeps out of the game. */
const ADMIN_ROLE = "admin";

export const LOADING_PLAYER_SESSION: PlayerSession = { isAdmin: false, status: "loading", userId: null };

/** `true` only when the API said that the user has the administrator role. */
export function readSessionIsAdmin(data: unknown): boolean {
  const user = (data as { user?: { role?: unknown } | null } | null)?.user;

  return user?.role === ADMIN_ROLE;
}

/** The user of the session, or `null` when the answer of the API is not a session. */
export function readSessionUser(data: unknown): { hasPlayer: boolean; id: string } | null {
  const user = (data as { user?: { hasPlayer?: unknown; id?: unknown } | null } | null)?.user;

  return typeof user?.id === "string" ? { hasPlayer: user.hasPlayer === true, id: user.id } : null;
}

/**
 * `useSession` loads the session again when the tab gets the focus, and has no data while it does or when
 * it fails. The last known session is kept then, so that a player is not taken out of the game. An answer that
 * is not a session is a failure too.
 */
export function resolvePlayerSession(
  previousSession: PlayerSession,
  { data, error, isPending }: SessionQuery,
): PlayerSession {
  const user = readSessionUser(data);

  if (user) {
    return {
      isAdmin: readSessionIsAdmin(data),
      status: user.hasPlayer ? "ready" : "withoutPlayer",
      userId: user.id,
    };
  }

  if (!isPending && !error && !data) {
    return { isAdmin: false, status: "loggedOut", userId: null };
  }

  if (previousSession.status !== "loading" && previousSession.status !== "unavailable") {
    return previousSession;
  }

  return { isAdmin: false, status: isPending ? "loading" : "unavailable", userId: null };
}
