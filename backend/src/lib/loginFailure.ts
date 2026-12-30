import { env } from "@/env";

const LOGIN_RETURN_PATHS = ["/api/auth/callback/", "/api/auth/error"];
const ERROR_CODE_PATTERN = /^[a-z0-9_]{1,64}$/;
const UNKNOWN_ERROR_CODE = "unknown_error";

/** The login page of the app, where every login that fails ends. */
export const loginPageUrl = new URL("/entrar", env.CLIENT_URL).href;

/** The addresses of the API that the browser itself opens during a login, so the user sees their answer. */
export function isLoginReturnPath(pathname: string): boolean {
  return LOGIN_RETURN_PATHS.some((loginReturnPath) => pathname.startsWith(loginReturnPath));
}

/**
 * Where to send the browser when the answer of Better Auth is a login that failed, or `null` when it is not.
 * Better Auth adds the description of the error to the address, and some codes are messages: only a code goes on.
 */
export function getLoginFailureUrl({ headers, status }: Response): string | null {
  if (status >= 400) {
    return buildLoginFailureUrl(UNKNOWN_ERROR_CODE);
  }

  const location = headers.get("location");

  if (!location?.startsWith(`${loginPageUrl}?`)) {
    return null;
  }

  const { searchParams } = new URL(location);
  // Without a `state` from Google, Better Auth puts the code in `state` instead of `error`.
  const errorCode =
    searchParams.get("error") ??
    (searchParams.get("state") === "state_not_found" ? "state_not_found" : null);

  // A login that worked can come back to the login page too.
  return errorCode === null ? null : buildLoginFailureUrl(errorCode);
}

function buildLoginFailureUrl(errorCode: string): string {
  const url = new URL(loginPageUrl);
  url.searchParams.set(
    "error",
    ERROR_CODE_PATTERN.test(errorCode) ? errorCode : UNKNOWN_ERROR_CODE
  );

  return url.href;
}
