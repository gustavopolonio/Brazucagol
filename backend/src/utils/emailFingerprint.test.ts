import assert from "node:assert/strict";
import { test } from "node:test";
import { getEmailFingerprint } from "@/utils/emailFingerprint";

test("the same e-mail has the same fingerprint, in any case and with spaces around it", () => {
  // SHA-256 of "zico@example.com". It is stored, so it can never change.
  const fingerprint = "6db8f028f2a98d628bd18428a2a6d8c3b9dbfe283643635a515455afdb7fee11";

  for (const email of ["zico@example.com", "Zico@Example.COM", "  zico@example.com\n"]) {
    assert.equal(getEmailFingerprint(email), fingerprint);
  }
});

test("another e-mail has another fingerprint", () => {
  const emails = ["zico@example.com", "zico@example.org", "zico2@example.com", ""];

  assert.equal(new Set(emails.map(getEmailFingerprint)).size, emails.length);
});
