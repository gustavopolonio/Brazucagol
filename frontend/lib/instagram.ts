const DEFAULT_INSTAGRAM_HANDLE = "brazucagol";

/** The same rule as `instagramHandleSchema` in `backend/src/routes/playerShareClaims.ts`. */
const INSTAGRAM_HANDLE_PATTERN = /^[A-Za-z0-9._]{1,30}$/;

/** What was typed or configured, without the spaces around it and the "@" that people write before it. */
export function toInstagramHandle(text: string): string {
  return text.trim().replace(/^@/, "");
}

export function isInstagramHandle(handle: string): boolean {
  return INSTAGRAM_HANDLE_PATTERN.test(handle);
}

export function getInstagramProfileUrl(handle: string): string {
  return `https://www.instagram.com/${encodeURIComponent(handle)}/`;
}

/** The official account of the game, without "@". The only place that has it: the image and the screens read it from here. */
export const OFFICIAL_INSTAGRAM_HANDLE: string =
  toInstagramHandle(process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE ?? "") || DEFAULT_INSTAGRAM_HANDLE;
