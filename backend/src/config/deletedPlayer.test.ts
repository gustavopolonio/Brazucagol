import assert from "node:assert/strict";
import { test } from "node:test";
import { DELETED_PLAYER_NAME, getDeletedPlayerInstagramHandle } from "@/config/deletedPlayer";

// The other tests import the constant, so this is the one that pins the text the owner chose.
test("a deleted player is shown as Jogador aposentado", () => {
  assert.equal(DELETED_PLAYER_NAME, "Jogador aposentado");
});

test("each deleted player has another Instagram account, which cannot exist and fits in the column", () => {
  const playerIds = [
    "00000000-0000-0000-0000-000000000000",
    "00000000-0000-0000-0000-000000000001",
    "10000000-0000-0000-0000-000000000000",
    "ffffffff-ffff-ffff-ffff-fffffffffffe",
    "ffffffff-ffff-ffff-ffff-ffffffffffff",
  ];
  const instagramHandles = playerIds.map(getDeletedPlayerInstagramHandle);

  // The unique index ignores the case
  assert.equal(new Set(instagramHandles.map((handle) => handle.toLowerCase())).size, 5);

  for (const instagramHandle of instagramHandles) {
    assert.ok(instagramHandle.length <= 30, instagramHandle);
    assert.doesNotMatch(instagramHandle, /^[A-Za-z0-9._]+$/);
  }
});
