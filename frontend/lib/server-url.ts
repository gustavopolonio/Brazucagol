/**
 * Public origin of the API and of the socket, without a trailing slash.
 * `null` when `NEXT_PUBLIC_SERVER_URL` is not set: the app then runs on mock data, with no session,
 * API or socket (see README.md).
 */
export const SERVER_URL: string | null =
  process.env.NEXT_PUBLIC_SERVER_URL?.trim().replace(/\/+$/, "") || null;
