import { type IncomingHttpHeaders } from "node:http";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "@/lib/auth";
import { db } from "@/lib/drizzle";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { canAccessGameplay } from "@/lib/authorization";

interface ResolvePlayerIdFromSocketHandshakeProps {
  requestHeaders: IncomingHttpHeaders;
  fallbackToken: string | undefined;
}

async function createHeadersFromToken(token: string): Promise<Headers | null> {
  const { authCookies } = await auth.$context;
  const headers = new Headers();

  try {
    headers.set("cookie", `${authCookies.sessionToken.name}=${token}`);
  } catch {
    // Malformed token. Do not rethrow: the error message contains the token and would be logged.
    return null;
  }

  return headers;
}

/**
 * The session comes from the cookie the browser sends in the handshake request, like in HTTP requests.
 *
 * `fallbackToken` (`handshake.auth.token`) exists only for clients without cookies, such as local test
 * scripts. If the request has any cookie the token is ignored, even when that cookie has no valid session.
 */
export async function resolvePlayerIdFromSocketHandshake({
  requestHeaders,
  fallbackToken,
}: ResolvePlayerIdFromSocketHandshakeProps): Promise<string | null> {
  let headers: Headers | null = null;

  if (requestHeaders.cookie) {
    headers = fromNodeHeaders(requestHeaders);
  } else if (fallbackToken) {
    headers = await createHeadersFromToken(fallbackToken);
  }

  if (!headers) {
    return null;
  }

  const session = await auth.api.getSession({ headers });
  console.log("SESSION FROM SOCKET:", session);

  if (!session?.user?.id || !canAccessGameplay(session.user.role) || !session.user.hasPlayer) {
    return null;
  }

  const player = await getPlayerIdByUserId({ db, userId: session.user.id });

  return player?.id ?? null;
}
