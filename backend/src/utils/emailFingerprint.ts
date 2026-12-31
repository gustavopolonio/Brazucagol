import crypto from "node:crypto";

/**
 * Tells that an e-mail is the same as another one without storing it. SHA-256 without a secret on purpose: a
 * secret can be changed, and then the e-mails from before would not be recognized anymore.
 */
export function getEmailFingerprint(email: string): string {
  return crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}
