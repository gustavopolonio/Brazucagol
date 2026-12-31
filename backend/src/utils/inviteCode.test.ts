import assert from "node:assert/strict";
import { test } from "node:test";
import { generateInviteCode, isInviteCode } from "@/utils/inviteCode";

test("each code is valid and different from the others", () => {
  const codes = Array.from({ length: 2000 }, generateInviteCode);

  assert.equal(new Set(codes).size, codes.length);
  assert.deepEqual(
    codes.filter((code) => !isInviteCode(code)),
    []
  );
});

test("the codes use all the 32 characters, which are never one that looks like another", () => {
  const characters = new Set(Array.from({ length: 2000 }, generateInviteCode).join(""));

  assert.equal(characters.size, 32);
  assert.deepEqual(
    ["0", "1", "I", "O"].filter((character) => characters.has(character)),
    []
  );
});

test("anything else is not a code", () => {
  const values = [
    "",
    "23456789ABC",
    "23456789ABCDE",
    "23456789abcd",
    "0123456789AB",
    " 23456789ABCD",
    "23456789ABCD\n",
    "23456789ABC\u0000",
    "' or 1=1 --",
  ];

  for (const value of values) {
    assert.equal(isInviteCode(value), false, JSON.stringify(value));
  }

  assert.equal(isInviteCode("23456789ABCD"), true);
});
