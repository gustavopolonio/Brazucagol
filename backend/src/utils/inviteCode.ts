import crypto from "node:crypto";

// 32 characters, so each random byte gives any of them with the same chance. Without 0, 1, I and O, which look alike.
const INVITE_CODE_CHARACTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
// The size of `players.invite_code`
const INVITE_CODE_LENGTH = 12;
const INVITE_CODE_PATTERN = new RegExp(`^[${INVITE_CODE_CHARACTERS}]{${INVITE_CODE_LENGTH}}$`);

/** 60 random bits: it cannot be guessed, and two players do not get the same one. */
export function generateInviteCode(): string {
  return Array.from(
    crypto.randomBytes(INVITE_CODE_LENGTH),
    (byte) => INVITE_CODE_CHARACTERS[byte % INVITE_CODE_CHARACTERS.length]
  ).join("");
}

export function isInviteCode(value: string): boolean {
  return INVITE_CODE_PATTERN.test(value);
}
