const DEFAULT_FAILURE_TEXT = "Não foi possível entrar agora. Tente novamente.";
const NO_RESPONSE_TEXT = "Não foi possível falar com o servidor. Tente novamente.";
const TOO_MANY_ATTEMPTS_TEXT = "Muitas tentativas seguidas. Espere alguns segundos e tente novamente.";

/** The errors that the user can do something about. The keys are the codes that Better Auth puts in the address. */
const RETURN_FAILURE_TEXTS = new Map([
  ["access_denied", "A entrada com o Google foi cancelada. Para jogar, tente novamente."],
  [
    "account_not_linked",
    "Já existe uma conta com este e-mail, mas o Google ainda não confirmou que ele é seu. " +
      "Confirme o e-mail no Google ou entre com outra conta.",
  ],
  ["email_not_found", "A sua conta do Google não informou um e-mail. Entre com outra conta."],
]);

/** What Better Auth adds to the address when it comes back from a login that failed. */
const FAILURE_PARAMETERS = ["error", "error_description"];

/** The same address, without the failure of a previous login. */
export function removeLoginFailure(currentUrl: string): string {
  const url = new URL(currentUrl);
  FAILURE_PARAMETERS.forEach((parameterName) => url.searchParams.delete(parameterName));

  return url.href;
}

/**
 * Where Google comes back to: the screen that the user wanted to open. The addresses are absolute, because the
 * API is on another origin.
 */
export function getLoginReturnUrls(currentUrl: string): { callbackURL: string; errorCallbackURL: string } {
  const callbackURL = removeLoginFailure(currentUrl);

  // Better Auth adds the error at the end, where it would be part of the hash.
  return { callbackURL, errorCallbackURL: callbackURL.split("#")[0] };
}

/** Why the login that just came back from Google failed, or `null` when none did. */
export function getReturnFailureText(currentUrl: string): string | null {
  const errorCode = new URL(currentUrl).searchParams.get("error");

  return errorCode === null ? null : (RETURN_FAILURE_TEXTS.get(errorCode) ?? DEFAULT_FAILURE_TEXT);
}

/** Why the API did not start the login. Without a status, it did not respond. */
export function getStartFailureText(status: number | null): string {
  if (status === null) {
    return NO_RESPONSE_TEXT;
  }

  return status === 429 ? TOO_MANY_ATTEMPTS_TEXT : DEFAULT_FAILURE_TEXT;
}

/** The Google page that the API answered with, or `null` when the answer is not an http(s) address. */
export function readGoogleLoginUrl(responseBody: unknown): string | null {
  if (typeof responseBody !== "object" || responseBody === null || !("url" in responseBody)) {
    return null;
  }

  try {
    const { href, protocol } = new URL(String(responseBody.url));

    return ["http:", "https:"].includes(protocol) ? href : null;
  } catch {
    return null;
  }
}
