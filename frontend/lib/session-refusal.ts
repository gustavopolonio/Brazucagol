import { ApiError, type createApiClient } from "./api-client.ts";

type ApiClient = ReturnType<typeof createApiClient>;

/** The chat also answers 403 for these, with a valid session. */
const CHAT_REFUSALS = ["muted", "not_in_club"];

/** Refusals so soon after another one do not say anything new about the session. */
const REFUSAL_INTERVAL_MILLISECONDS = 10_000;

/** The API did not accept the session, so it has to be checked again. */
export function isSessionRefusal(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 401 || (error.status === 403 && !CHAT_REFUSALS.includes(error.serverMessage ?? "")))
  );
}

/**
 * The same client, that also tells when the session is refused, at most once in each interval. So requests
 * that fail together, or again when the socket connects, reload the session one time. A later refusal counts
 * again, because the session may have ended only after the last reload.
 */
export function watchSessionRefusals(
  client: Pick<ApiClient, "get" | "patch" | "post">,
  onSessionRefused: () => void,
  getCurrentTimestamp: () => number = Date.now,
): Pick<ApiClient, "get" | "patch" | "post"> {
  let lastRefusalTimestamp = -Infinity;

  async function watch<ResponseBody>(request: Promise<ResponseBody>): Promise<ResponseBody> {
    try {
      return await request;
    } catch (error) {
      const currentTimestamp = getCurrentTimestamp();

      if (isSessionRefusal(error) && currentTimestamp - lastRefusalTimestamp >= REFUSAL_INTERVAL_MILLISECONDS) {
        lastRefusalTimestamp = currentTimestamp;
        onSessionRefused();
      }

      throw error;
    }
  }

  return {
    get: (path, options) => watch(client.get(path, options)),
    patch: (path, options) => watch(client.patch(path, options)),
    post: (path, options) => watch(client.post(path, options)),
  };
}
