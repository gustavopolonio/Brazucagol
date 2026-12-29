import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const NOW = new Date("2026-03-10T15:30:00.000Z");

let gameplay: typeof import("@/utils/gameplay");

before(async () => {
  mockModule("../env/index.ts", {
    env: { COOLDOWN_STANDARD_SECONDS: 600, COOLDOWN_VIP_SECONDS: 300 },
  });
  gameplay = await import("@/utils/gameplay");
});

test("the cooldown is 10 minutes, or 5 minutes while the VIP is active", () => {
  const vipExpiresIn = (milliseconds: number) => new Date(NOW.getTime() + milliseconds);

  assert.equal(gameplay.resolveCooldownTtlInSeconds(null, NOW), 600);
  assert.equal(gameplay.resolveCooldownTtlInSeconds(vipExpiresIn(-1), NOW), 600);
  assert.equal(gameplay.resolveCooldownTtlInSeconds(vipExpiresIn(0), NOW), 600);
  assert.equal(gameplay.resolveCooldownTtlInSeconds(vipExpiresIn(1), NOW), 300);
});

test("the next auto goal is one cooldown later", () => {
  assert.equal(gameplay.getNextAutoGoalTimestamp(1_000, 600), 601_000);
});
