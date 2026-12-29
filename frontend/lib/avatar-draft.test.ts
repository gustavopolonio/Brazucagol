import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_AVATAR_3D_CONFIG, type Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";

const DRAFT_CONFIG: Avatar3dConfig = { ...DEFAULT_AVATAR_3D_CONFIG, hairId: "hair_afro" };

test("keeps the changes in the tab, only for the player that made them", async () => {
  const items = new Map<string, string>();
  // Before the import, because the store reads what is kept when it is created.
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => items.get(key) ?? null,
      removeItem: (key: string) => items.delete(key),
      setItem: (key: string, value: string) => items.set(key, value),
    },
  });
  const { useAvatarDraftStore } = await import("../stores/avatarDraftStore.ts");
  const { clearDraft, getDraft, keepDraft } = useAvatarDraftStore.getState();
  assert.equal(getDraft("user-1"), null);

  keepDraft(DRAFT_CONFIG, "user-1");
  assert.deepEqual(getDraft("user-1"), DRAFT_CONFIG);
  assert.equal(getDraft("user-2"), null);
  assert.equal(getDraft(null), null);

  // What the page finds after the login
  useAvatarDraftStore.setState({ draft: null });
  items.set("brazucagol:avatar-draft", JSON.stringify({
    state: { draft: { config: { ...DRAFT_CONFIG, eyesId: "removed" }, userId: "user-1" } },
    version: 0,
  }));
  await useAvatarDraftStore.persist.rehydrate();
  assert.deepEqual(getDraft("user-1"), DRAFT_CONFIG);

  clearDraft();
  assert.equal(getDraft("user-1"), null);
  assert.ok(![...items.values()].join().includes("hair_afro"));
});
