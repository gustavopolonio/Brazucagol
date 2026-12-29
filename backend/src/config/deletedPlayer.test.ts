import assert from "node:assert/strict";
import { test } from "node:test";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";

// The other tests import the constant, so this is the one that pins the text the owner chose.
test("a deleted player is shown as Jogador aposentado", () => {
  assert.equal(DELETED_PLAYER_NAME, "Jogador aposentado");
});
