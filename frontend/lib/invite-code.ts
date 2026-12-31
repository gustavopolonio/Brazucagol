const STORAGE_KEY = "brazucagol:invite-code";
const INVITE_PARAMETER = "ref";

/** The codes that `backend/src/utils/inviteCode.ts` creates. So a `ref` of another site does not replace a real one. */
const INVITE_CODE_PATTERN = /^[2-9A-HJ-NP-Z]{12}$/;

type InviteStorage = Pick<Storage, "getItem" | "removeItem" | "setItem">;
type GetInviteStorage = () => InviteStorage;

/** What a player sends to the friends. It opens the home, but the code is read in any address of the app. */
export function getInviteLink(origin: string, code: string): string {
  return `${origin}/?${INVITE_PARAMETER}=${code}`;
}

function toInviteCode(value: string | null): string | null {
  return value !== null && INVITE_CODE_PATTERN.test(value) ? value : null;
}

/**
 * Keeps the code of the address in the browser, because the user can leave the page before creating the player, for
 * example to log in. Returns the address without it, or `null` when the address has to stay as it is: without a code,
 * or when the browser did not keep it.
 */
export function keepInviteCode(currentUrl: string, getStorage: GetInviteStorage): string | null {
  const url = new URL(currentUrl);
  const inviteCode = toInviteCode(url.searchParams.get(INVITE_PARAMETER));

  if (!inviteCode) {
    return null;
  }

  try {
    getStorage().setItem(STORAGE_KEY, inviteCode);
  } catch {
    // Without storage the code stays in the address, which the login also keeps.
    return null;
  }

  url.searchParams.delete(INVITE_PARAMETER);

  return url.href;
}

/** The code to send with the new player, or `null` when nobody invited the user. */
export function findInviteCode(currentUrl: string, getStorage: GetInviteStorage): string | null {
  const addressCode = toInviteCode(new URL(currentUrl).searchParams.get(INVITE_PARAMETER));

  if (addressCode) {
    return addressCode;
  }

  try {
    return toInviteCode(getStorage().getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function forgetInviteCode(getStorage: GetInviteStorage): void {
  try {
    getStorage().removeItem(STORAGE_KEY);
  } catch {
    // Without storage there is nothing to forget.
  }
}
