import { avatarApi } from "@/lib/avatar-api";
import { createAvatarClient, type AvatarClient } from "@/lib/avatar-client";
import { SERVER_URL } from "@/lib/server-url";

let avatarClient: AvatarClient | null = null;

/** The only one of the app. `null` outside the browser and when the app runs on mock data. */
export function getAvatarClient(): AvatarClient | null {
  if (typeof window === "undefined" || !SERVER_URL) {
    return null;
  }

  avatarClient ??= createAvatarClient({ api: avatarApi });

  return avatarClient;
}
