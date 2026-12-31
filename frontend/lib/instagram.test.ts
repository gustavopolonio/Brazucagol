import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { getInstagramProfileUrl, isInstagramHandle, OFFICIAL_INSTAGRAM_HANDLE, toInstagramHandle } from "./instagram.ts";

const importAgain = async (configuredHandle: string) => {
  process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE = configuredHandle;
  const { OFFICIAL_INSTAGRAM_HANDLE: handle } = (await import(
    `./instagram.ts?handle=${encodeURIComponent(configuredHandle)}`
  )) as typeof import("./instagram.ts");
  delete process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE;

  return handle;
};

test("the official account can be configured, with or without @", async () => {
  assert.equal(OFFICIAL_INSTAGRAM_HANDLE, "brazucagol");
  assert.equal(await importAgain(" @brazucagol.oficial "), "brazucagol.oficial");
  assert.equal(await importAgain("  "), "brazucagol");
});

test("accepts the handles that the server accepts", () => {
  const source = readFileSync(new URL("../../backend/src/routes/playerShareClaims.ts", import.meta.url), "utf8");
  assert.ok(source.includes("[A-Za-z0-9._]{1,30}"));

  for (const text of ["craque", "@Craque_10.gols", "  @craque ", "a".repeat(30)]) {
    assert.equal(isInstagramHandle(toInstagramHandle(text)), true, text);
  }

  for (const text of ["", "@", "@@craque", "joão", "craque 10", "instagram.com/craque", "a".repeat(31)]) {
    assert.equal(isInstagramHandle(toInstagramHandle(text)), false, text);
  }
});

test("the address of a profile", () => {
  assert.equal(getInstagramProfileUrl("craque.10"), "https://www.instagram.com/craque.10/");
});
