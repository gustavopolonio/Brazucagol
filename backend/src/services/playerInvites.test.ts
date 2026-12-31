import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import type { Transaction } from "@/lib/drizzle";
import { createModuleMocker } from "@/testSupport/mockModule";
import { getEmailFingerprint } from "@/utils/emailFingerprint";

const mockModule = createModuleMocker(import.meta.url);
const CODE = "23456789ABCD";
const NOW = new Date("2026-03-10T15:30:00.000Z");
const INVITER = { id: "inviter-player", userId: "inviter-user" };
const VIP_ITEM = { id: "vip-24h" };
const NOTIFICATION = { id: "notification" };
const NEVER_EXPIRES = { expiresAt: null, expiresAfterSeasonId: null };
const INVITED = {
  invitedPlayerId: "invited-player",
  invitedUserId: "invited-user",
  invitedUserEmail: "Invited@Throwaway.test",
};
const transaction = {} as Transaction;

let inviter: typeof INVITER | null;
let loggedPlayer: { id: string; inviteCode: string | null } | null;
let assignedCode: string | null;
let rewardedCount: number;
let vipItem: typeof VIP_ITEM | null;
let isEmailInvitedBefore: boolean;
// What was done in the database, in order
let calls: Array<[string, unknown]>;
let playerInvites: typeof import("@/services/playerInvites");

function record(name: string, answer: () => unknown = () => undefined) {
  return async (props: unknown) => {
    calls.push([name, props]);
    return answer();
  };
}

before(async () => {
  mockModule("../lib/drizzle.ts", { db: {} });
  mockModule("../repositories/playerRepository.ts", {
    assignPlayerInviteCode: record("assignCode", () => assignedCode),
    getPlayerByInviteCodeForUpdate: record("lockInviter", () => inviter),
    getPlayerInviteCodeByUserId: async () => loggedPlayer,
  });
  mockModule("../repositories/playerInvitesRepository.ts", {
    countPlayerInvites: record("count", () => ({ invitedCount: 12, rewardedCount })),
    tryCreatePlayerInvite: record("insertInvite", () => !isEmailInvitedBefore),
  });
  mockModule("../repositories/storeItemsRepository.ts", {
    getStoreItemByTypeAndDurationSeconds: record("findItem", () => vipItem),
  });
  mockModule("../repositories/playerItemsRepository.ts", {
    upsertPlayerItemQuantityIncrease: record("giveItem"),
  });
  mockModule("../repositories/playerNotificationsRepository.ts", {
    createPlayerNotification: record("notify", () => NOTIFICATION),
  });
  mock.timers.enable({ apis: ["Date"], now: NOW });

  playerInvites = await import("@/services/playerInvites");
});

beforeEach(() => {
  inviter = INVITER;
  loggedPlayer = { id: "player", inviteCode: CODE };
  assignedCode = null;
  rewardedCount = 0;
  vipItem = VIP_ITEM;
  isEmailInvitedBefore = false;
  calls = [];
});

function registerInvite(inviteCode: string | undefined, invitedUserId = INVITED.invitedUserId) {
  return playerInvites.registerPlayerInvite({
    transaction,
    inviteCode,
    ...INVITED,
    invitedUserId,
  });
}

function getCallNames() {
  return calls.map(([name]) => name);
}

test("the inviter gets one VIP of 24 hours that never expires, and a notification", async () => {
  assert.equal(await registerInvite(CODE), NOTIFICATION);

  assert.deepEqual(calls, [
    ["lockInviter", { db: transaction, inviteCode: CODE }],
    ["count", { db: transaction, inviterPlayerId: INVITER.id }],
    ["findItem", { db: transaction, itemType: "vip", durationSeconds: 86_400 }],
    [
      "insertInvite",
      {
        db: transaction,
        inviterPlayerId: INVITER.id,
        invitedPlayerId: INVITED.invitedPlayerId,
        invitedEmailFingerprint: getEmailFingerprint("invited@throwaway.test"),
        rewardedAt: NOW,
      },
    ],
    [
      "giveItem",
      {
        db: transaction,
        playerId: INVITER.id,
        itemId: VIP_ITEM.id,
        quantityToIncrease: 1,
        expiry: NEVER_EXPIRES,
      },
    ],
    [
      "notify",
      {
        db: transaction,
        playerId: INVITER.id,
        type: "vip_received",
        payload: {
          itemId: VIP_ITEM.id,
          quantity: 1,
          lots: [{ quantity: 1, expiresAt: null, expiryType: "never" }],
          vipDurationSeconds: 86_400,
          reason: "invite_reward",
        },
      },
    ],
  ]);
});

test("the 10th invite is rewarded, and the ones after it are only recorded", async () => {
  rewardedCount = 9;
  assert.equal(await registerInvite(CODE), NOTIFICATION);

  for (rewardedCount of [10, 11]) {
    calls = [];
    assert.equal(await registerInvite(CODE), null);
    assert.deepEqual(getCallNames(), ["lockInviter", "count", "insertInvite"]);
    assert.equal((calls[2][1] as { rewardedAt: Date | null }).rewardedAt, null);
  }
});

test("without a code, or with one that cannot exist, the database is not asked", async () => {
  for (const inviteCode of [undefined, "", "abc", `${CODE}A`, "23456789abcd"]) {
    assert.equal(await registerInvite(inviteCode), null);
  }

  assert.deepEqual(calls, []);
});

test("a code of nobody and the own code are ignored", async () => {
  assert.equal(await registerInvite(CODE, INVITER.userId), null);
  inviter = null;
  assert.equal(await registerInvite(CODE), null);

  assert.deepEqual(getCallNames(), ["lockInviter", "lockInviter"]);
});

test("an e-mail that was already invited gives nothing", async () => {
  isEmailInvitedBefore = true;

  assert.equal(await registerInvite(CODE), null);
  assert.deepEqual(getCallNames(), ["lockInviter", "count", "findItem", "insertInvite"]);
});

test("without the VIP item in the store the invite is recorded, without a reward", async (context) => {
  const consoleError = context.mock.method(console, "error", () => {});
  vipItem = null;

  assert.equal(await registerInvite(CODE), null);

  assert.deepEqual(getCallNames(), ["lockInviter", "count", "findItem", "insertInvite"]);
  assert.equal((calls[3][1] as { rewardedAt: Date | null }).rewardedAt, null);
  assert.equal(consoleError.mock.callCount(), 1);
});

test("a player keeps its code, and gets one when it has none", async () => {
  const answer = { invitedCount: 12, rewardedCount: 10, maxRewards: 10 };
  rewardedCount = 10;

  assert.deepEqual(await playerInvites.getLoggedPlayerInvite({ userId: "user" }), {
    code: CODE,
    ...answer,
  });
  assert.deepEqual(getCallNames(), ["count"]);

  // The code that another request saved first, not the one that was sent
  loggedPlayer = { id: "player", inviteCode: null };
  assignedCode = "DCBA98765432";
  assert.deepEqual(await playerInvites.getLoggedPlayerInvite({ userId: "user" }), {
    code: "DCBA98765432",
    ...answer,
  });
});

test("who has no player has no code, also when it was just deleted", async () => {
  for (loggedPlayer of [null, { id: "player", inviteCode: null }]) {
    await assert.rejects(playerInvites.getLoggedPlayerInvite({ userId: "user" }), {
      message: "Player not found.",
    });
  }
});
