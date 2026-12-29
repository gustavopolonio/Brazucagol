import { type IncomingMessage } from "node:http";
import { env } from "@/env";

const ALLOWED_ORIGIN = new URL(env.CLIENT_URL).origin;

/**
 * The CORS settings do not apply to websocket upgrades, and browsers send the session cookie in them from
 * any site, so the origin of every handshake is checked here.
 */
export function allowSocketRequest(
  request: IncomingMessage,
  callback: (error: string | null | undefined, success: boolean) => void
): void {
  const { origin } = request.headers;

  // Only non-browser clients, such as local test scripts, send no Origin.
  const isAllowed = origin ? origin === ALLOWED_ORIGIN : env.NODE_ENV !== "production";

  if (!isAllowed) {
    // Do not log the request itself: its headers contain the session cookie.
    console.warn("Socket connection refused: origin not allowed", { origin });
  }

  callback(isAllowed ? null : "Origin not allowed", isAllowed);
}
