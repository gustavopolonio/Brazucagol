import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";

import { readSessionUser } from "@/lib/player-session";
import type { SessionCheck } from "@/lib/socket-client";

const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_SERVER_URL,
  // The default plugin opens any address that the API answers: `LoginPrompt` checks it first.
  disableDefaultFetchPlugins: true,
  plugins: [inferAdditionalFields({
    user: {
      hasPlayer: {
        type: "boolean"
      },
      role: {
        type: "string"
      }
    }
  })],
});

export const { signIn, useSession, signOut, getSession } = authClient;

/** Asks the API whether the session still has a player that can play. When it does not, `useSession` is updated too. */
export async function checkPlayerSession(): Promise<SessionCheck> {
  const { data, error } = await getSession();
  const user = readSessionUser(data);

  // An answer that is not a session says nothing about it.
  if (error || (data && !user)) {
    return "unknown";
  }

  if (user?.status === "ready") {
    return "valid";
  }

  authClient.$store.notify("$sessionSignal");
  return "invalid";
}
