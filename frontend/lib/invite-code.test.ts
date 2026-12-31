import assert from "node:assert/strict";
import { test } from "node:test";

import { findInviteCode, forgetInviteCode, getInviteLink, keepInviteCode } from "./invite-code.ts";

const CODE = "23456789ABCD";
const OTHER_CODE = "ZYXWVUTSRQPN";

function createStorage() {
  const items = new Map<string, string>();

  return () => ({
    getItem: (key: string) => items.get(key) ?? null,
    removeItem: (key: string) => void items.delete(key),
    setItem: (key: string, value: string) => void items.set(key, value),
  });
}

function getBlockedStorage(): never {
  throw new Error("The storage is blocked");
}

test("keeps the code of a link opened in any address, and takes only it out of the address", () => {
  const cases = [
    [getInviteLink("https://app.test", CODE), "https://app.test/"],
    [`https://app.test/noticias/1?ref=${CODE}&tab=all#top`, "https://app.test/noticias/1?tab=all#top"],
    [`https://app.test/entrar?error=access_denied&ref=${CODE}`, "https://app.test/entrar?error=access_denied"],
  ];

  for (const [address, cleanAddress] of cases) {
    const getStorage = createStorage();

    assert.equal(keepInviteCode(address, getStorage), cleanAddress);
    // After the login the address has no code.
    assert.equal(findInviteCode("https://app.test/", getStorage), CODE);
  }
});

test("the last link is the one that counts", () => {
  const getStorage = createStorage();

  keepInviteCode(`https://app.test/?ref=${CODE}`, getStorage);
  keepInviteCode(`https://app.test/?ref=${OTHER_CODE}`, getStorage);
  assert.equal(findInviteCode("https://app.test/", getStorage), OTHER_CODE);
});

test("an address without a real code changes nothing, and does not replace the one that was kept", () => {
  const getStorage = createStorage();
  const addresses = ["", "?ref=", "?ref=google", `?ref=${CODE}A`, `?ref=${CODE.toLowerCase()}`, "?ref=0123456789AB", "?ref=%00"];

  for (const address of addresses) {
    assert.equal(keepInviteCode(`https://app.test/${address}`, getStorage), null);
    assert.equal(findInviteCode(`https://app.test/${address}`, getStorage), null);
  }

  keepInviteCode(`https://app.test/?ref=${CODE}`, getStorage);

  for (const address of addresses) {
    assert.equal(keepInviteCode(`https://app.test/${address}`, getStorage), null);
    assert.equal(findInviteCode(`https://app.test/${address}`, getStorage), CODE);
  }
});

test("a code that was forgotten is not sent again", () => {
  const getStorage = createStorage();

  keepInviteCode(`https://app.test/?ref=${CODE}`, getStorage);
  forgetInviteCode(getStorage);
  assert.equal(findInviteCode("https://app.test/", getStorage), null);
});

test("a stored value that is not a code is ignored", () => {
  const getStorage = createStorage();

  getStorage().setItem("brazucagol:invite-code", "<script>");
  assert.equal(findInviteCode("https://app.test/", getStorage), null);
});

test("without storage the code stays in the address and is read from there", () => {
  const address = `https://app.test/?ref=${CODE}`;

  assert.equal(keepInviteCode(address, getBlockedStorage), null);
  assert.equal(findInviteCode(address, getBlockedStorage), CODE);
  assert.equal(findInviteCode("https://app.test/", getBlockedStorage), null);
  assert.doesNotThrow(() => forgetInviteCode(getBlockedStorage));
});
