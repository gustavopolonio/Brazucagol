import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";

import type { SessionCheck } from "@/lib/socket-client";

const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_SERVER_URL,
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

/** Asks the API whether the session still has a player. When it does not, `useSession` is updated too. */
export async function checkPlayerSession(): Promise<SessionCheck> {
  const { data, error } = await getSession();

  if (error) {
    return "unknown";
  }

  if (data?.user.hasPlayer) {
    return "valid";
  }

  authClient.$store.notify("$sessionSignal");
  return "invalid";
}
