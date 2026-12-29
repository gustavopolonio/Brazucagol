import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { drizzle } from "drizzle-orm/pg-proxy";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";

const TRANSFER_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_ID = "22222222-2222-4222-8222-222222222222";
const PLAYER_ID = "33333333-3333-4333-8333-333333333333";
const CREATED_AT = "2026-12-29 12:00:00+00";

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

// Same column order as the select of listClubToPlayerItemTransferHistory
function buildTransferRow(playerName: string, playerDeletedAt: string | null) {
  return [
    TRANSFER_ID,
    ITEM_ID,
    PLAYER_ID,
    "VIP",
    "vip",
    3600,
    playerName,
    playerDeletedAt,
    1,
    "club_give",
    CREATED_AT,
  ];
}

test("the items given to a deleted player stay in the history, without the real name", async () => {
  const rows = [
    buildTransferRow("Canhotinha10", null),
    buildTransferRow("Real name", "2026-12-30 12:00:00+00"),
  ];
  // Runs the real repository
  mockModule("../lib/drizzle.ts", { db: drizzle(async () => ({ rows })) });
  mockModule("./clubAccess.ts", { assertClubMembershipAccess: async () => {} });
  const { getClubItemTransferHistory } = await import("@/services/clubItemTransferHistory");

  const { transfers } = await getClubItemTransferHistory({ userId: "user", clubId: "club" });

  const transfer = {
    id: TRANSFER_ID,
    itemId: ITEM_ID,
    toPlayerId: PLAYER_ID,
    name: "VIP",
    type: "vip",
    durationSeconds: 3600,
    quantity: 1,
    reason: "club_give",
    createdAt: new Date(CREATED_AT),
  };
  assert.deepEqual(transfers, [
    { ...transfer, playerName: "Canhotinha10" },
    { ...transfer, playerName: DELETED_PLAYER_NAME },
  ]);
});
