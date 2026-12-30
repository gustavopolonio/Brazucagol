/**
 * - `admin`: logged in as an administrator, who does not play, even with a player from before.
 * - `mock`: no `NEXT_PUBLIC_SERVER_URL`, the screens use mock data and need no session.
 * - `unavailable`: the session could not be loaded, for example because the API did not respond.
 * - `ready`: logged in, with a player.
 */
export type PlayerSessionStatus =
  | "admin"
  | "loading"
  | "loggedOut"
  | "mock"
  | "ready"
  | "unavailable"
  | "withoutPlayer";

export type PlayerSession = {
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

export const LOADING_PLAYER_SESSION: PlayerSession = { status: "loading", userId: null };

type SessionUser = {
  id: string;
  /** Only to decide what to show: the API checks the role in every request by itself. */
  status: "admin" | "ready" | "withoutPlayer";
};

/** The user of the session, or `null` when the answer of the API is not a session. */
export function readSessionUser(data: unknown): SessionUser | null {
  const user = (data as { user?: { hasPlayer?: unknown; id?: unknown; role?: unknown } | null } | null)?.user;

  if (typeof user?.id !== "string") {
    return null;
  }

  if (user.role === ADMIN_ROLE) {
    return { id: user.id, status: "admin" };
  }

  return { id: user.id, status: user.hasPlayer === true ? "ready" : "withoutPlayer" };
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
    return { status: user.status, userId: user.id };
  }

  if (!isPending && !error && !data) {
    return { status: "loggedOut", userId: null };
  }

  if (previousSession.status !== "loading" && previousSession.status !== "unavailable") {
    return previousSession;
  }

  return { status: isPending ? "loading" : "unavailable", userId: null };
}
