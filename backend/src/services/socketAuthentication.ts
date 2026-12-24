import { auth } from "@/lib/auth";
import { db } from "@/lib/drizzle";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { canAccessGameplay } from "@/lib/authorization";

interface ResolvePlayerIdFromSocketTokenProps {
  token: string | undefined;
}

export async function resolvePlayerIdFromSocketToken({
  token,
}: ResolvePlayerIdFromSocketTokenProps): Promise<string | null> {
  if (!token) {
    return null;
  }

  const headers = new Headers();

  try {
    headers.set("cookie", `better-auth.session_token=${token}`);
  } catch {
    // Malformed token. Do not rethrow: the error message contains the token and would be logged.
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
