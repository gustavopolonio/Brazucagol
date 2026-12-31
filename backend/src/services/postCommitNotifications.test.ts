import assert from "node:assert/strict";
import { before, beforeEach, mock, test, type Mock } from "node:test";
import type { ClubTransferProposalStatus, NotificationType, StoreItem } from "@/db/schema";
import type { ClubRoleValue } from "@/repositories/clubMembersRepository";

const TARGET_PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const PRESIDENT_PLAYER_ID = "22222222-2222-4222-8222-222222222222";
const RIVAL_PRESIDENT_PLAYER_ID = "33333333-3333-4333-8333-333333333333";
const TARGET_CLUB_PRESIDENT_PLAYER_ID = "44444444-4444-4444-8444-444444444444";
const PROPOSER_CLUB_ID = "55555555-5555-4555-8555-555555555555";
const RIVAL_CLUB_ID = "66666666-6666-4666-8666-666666666666";
const TARGET_CLUB_ID = "77777777-7777-4777-8777-777777777777";
const PROPOSAL_ID = "88888888-8888-4888-8888-888888888888";
const RIVAL_PROPOSAL_ID = "99999999-9999-4999-8999-999999999999";
const TARGET_USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VIP_ITEM_ID = "vip-item";
const TRANSFER_PASS_ITEM_ID = "transfer-pass-item";
const AVATAR_ITEM_ID = "avatar-item";
const ORDER_NSU = "order-nsu";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const ITEM_TYPE_BY_ID: Record<string, StoreItem["type"]> = {
  [VIP_ITEM_ID]: "vip",
  [TRANSFER_PASS_ITEM_ID]: "transfer_pass",
  [AVATAR_ITEM_ID]: "avatar_item",
};

interface FakeMembership {
  playerId: string;
  clubId: string;
  role: ClubRoleValue;
  nextClubId: string | null;
}

interface FakeProposal {
  id: string;
  proposerClubId: string;
  targetPlayerCurrentClubId: string;
  targetPlayerId: string;
  transferPassItemId: string;
  status: ClubTransferProposalStatus;
  expiresAt: Date;
  resolvedAt: Date | null;
}

interface FakeDatabase {
  memberships: FakeMembership[];
  proposals: FakeProposal[];
  // Key: `${ownerId}:${itemId}`, where the owner is a club or a player
  itemQuantities: Record<string, number>;
  itemTransferLogsCount: number;
  paymentOrderStatus: "pending" | "paid";
}

let database: FakeDatabase = {
  memberships: [],
  proposals: [],
  itemQuantities: {},
  itemTransferLogsCount: 0,
  paymentOrderStatus: "pending",
};
let isLeaderListDown = false;
let attemptedNotifications: Array<{ playerId: string; type: NotificationType }> = [];
let consoleErrorMock: Mock<typeof console.error>;

let clubEconomy: typeof import("@/services/clubEconomy");
let clubTransfer: typeof import("@/services/clubTransfer");
let playerTransfer: typeof import("@/services/playerTransfer");
let paymentWebhook: typeof import("@/services/paymentWebhook");
let createPaymentWebhookToken: typeof import("@/services/paymentWebhookToken").createPaymentWebhookToken;
let transferProposalExpiration: typeof import("@/workers/transferProposalExpiration");

// Undoes every change when the callback fails, like a real transaction
const fakeDb = {
  transaction: async (callback: (transaction: object) => Promise<unknown>) => {
    const databaseBeforeTransaction = structuredClone(database);

    try {
      return await callback({});
    } catch (error) {
      database = databaseBeforeTransaction;
      throw error;
    }
  },
};

function getItemQuantity(ownerId: string, itemId: string): number {
  return database.itemQuantities[`${ownerId}:${itemId}`] ?? 0;
}

function changeItemQuantity(ownerId: string, itemId: string, quantityChange: number) {
  const quantity = getItemQuantity(ownerId, itemId) + quantityChange;

  if (quantity < 0) {
    return null;
  }

  database.itemQuantities[`${ownerId}:${itemId}`] = quantity;
  return { quantity };
}

function findMembership(playerId: string): FakeMembership | null {
  return database.memberships.find((membership) => membership.playerId === playerId) ?? null;
}

function findProposal(proposalId: string): FakeProposal | null {
  return database.proposals.find((proposal) => proposal.id === proposalId) ?? null;
}

function getPaymentOrder() {
  return {
    id: "payment-order",
    orderNsu: ORDER_NSU,
    playerId: TARGET_PLAYER_ID,
    amountCents: 1000,
    status: database.paymentOrderStatus,
    createdAt: new Date(),
  };
}

function buildProposal(
  id: string,
  proposerClubId: string,
  expiresAt = new Date(Date.now() + ONE_DAY_MS)
): FakeProposal {
  return {
    id,
    proposerClubId,
    targetPlayerCurrentClubId: TARGET_CLUB_ID,
    targetPlayerId: TARGET_PLAYER_ID,
    transferPassItemId: TRANSFER_PASS_ITEM_ID,
    status: "pending",
    expiresAt,
    resolvedAt: null,
  };
}

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", {
    env: {
      TRANSFER_PROPOSAL_EXPIRATION_WORKER_INTERVAL_MS: 60_000,
      INFINITEPAY_WEBHOOK_SECRET: "unit-tests-webhook-secret-unit-tests",
    },
  });
  mockModule("../lib/drizzle.ts", { db: fakeDb });
  mockModule("../lib/redis.ts", { redisClient: {} });
  mockModule("../sockets/chatRooms.ts", { syncPlayerClubChatRoom: async () => {} });
  mockModule("../sockets/clubRooms.ts", { syncPlayerClubRoom: async () => {} });
  mockModule("../services/achievements.ts", { unlockAchievement: async () => {} });
  mockModule("../services/infinitePay.ts", {
    checkInfinitePayPayment: async () => ({
      isPaid: true,
      amountCents: 1000,
      paidAmountCents: 1000,
      captureMethod: "pix",
    }),
  });

  const clubMembersRepository = await import("@/repositories/clubMembersRepository");
  mockModule("../repositories/clubMembersRepository.ts", {
    ...clubMembersRepository,
    lockActiveClubMembershipsByPlayerIds: async () => {},
    getPlayerActiveClubMembershipForUpdate: async ({ playerId }: { playerId: string }) =>
      findMembership(playerId),
    getClubMembershipByPlayerAndClubForUpdate: async (props: {
      playerId: string;
      clubId: string;
    }) => {
      const membership = findMembership(props.playerId);
      return membership?.clubId === props.clubId ? membership : null;
    },
    markPlayerLeftClub: async ({ playerId }: { playerId: string }) => {
      const membership = findMembership(playerId);
      database.memberships = database.memberships.filter(
        (currentMembership) => currentMembership !== membership
      );
      return membership;
    },
    createClubMembership: async ({ playerId, clubId, role }: Omit<FakeMembership, "nextClubId">) =>
      database.memberships.push({ playerId, clubId, role, nextClubId: null }),
    listActiveClubMemberPlayerIdsByRoles: async (props: {
      clubId: string;
      roles: ClubRoleValue[];
    }) => {
      if (isLeaderListDown) {
        throw new Error("Database is down.");
      }

      return database.memberships
        .filter(({ clubId, role }) => clubId === props.clubId && props.roles.includes(role))
        .map(({ playerId }) => playerId);
    },
  });

  const clubItemsRepository = await import("@/repositories/clubItemsRepository");
  mockModule("../repositories/clubItemsRepository.ts", {
    ...clubItemsRepository,
    listClubItemLotsForUpdate: async (props: { clubId: string; itemId: string }) => [
      {
        id: `${props.clubId}:${props.itemId}`,
        quantity: getItemQuantity(props.clubId, props.itemId),
        expiresAt: null,
        expiresAfterSeasonId: null,
      },
    ],
    decrementClubItemLot: async (props: { lotId: string; quantityToDecrease: number }) => {
      database.itemQuantities[props.lotId] -= props.quantityToDecrease;
      return { quantity: database.itemQuantities[props.lotId] };
    },
    upsertClubItemQuantityIncrease: async (props: {
      clubId: string;
      itemId: string;
      quantityToIncrease: number;
    }) => changeItemQuantity(props.clubId, props.itemId, props.quantityToIncrease),
    decrementClubItemQuantity: async (props: {
      clubId: string;
      itemId: string;
      quantityToDecrease: number;
    }) => changeItemQuantity(props.clubId, props.itemId, -props.quantityToDecrease),
  });

  const playerItemsRepository = await import("@/repositories/playerItemsRepository");
  mockModule("../repositories/playerItemsRepository.ts", {
    ...playerItemsRepository,
    getPlayerOwnedItemByTypeForUpdate: async ({ playerId }: { playerId: string }) =>
      getItemQuantity(playerId, TRANSFER_PASS_ITEM_ID) > 0
        ? { itemId: TRANSFER_PASS_ITEM_ID }
        : null,
    upsertPlayerItemQuantityIncrease: async (props: {
      playerId: string;
      itemId: string;
      quantityToIncrease: number;
    }) => changeItemQuantity(props.playerId, props.itemId, props.quantityToIncrease),
    decrementPlayerItemQuantity: async (props: {
      playerId: string;
      itemId: string;
      quantityToDecrease: number;
    }) => changeItemQuantity(props.playerId, props.itemId, -props.quantityToDecrease),
  });

  const clubTransferProposalsRepository =
    await import("@/repositories/clubTransferProposalsRepository");
  mockModule("../repositories/clubTransferProposalsRepository.ts", {
    ...clubTransferProposalsRepository,
    hasPendingClubTransferProposal: async () => false,
    createClubTransferProposal: async ({
      proposerClubId,
      expiresAt,
    }: {
      proposerClubId: string;
      expiresAt: Date;
    }) => {
      const proposal = buildProposal(PROPOSAL_ID, proposerClubId, expiresAt);
      database.proposals.push(proposal);
      return proposal;
    },
    getClubTransferProposalById: async ({ proposalId }: { proposalId: string }) =>
      findProposal(proposalId),
    getClubTransferProposalByIdForUpdate: async ({ proposalId }: { proposalId: string }) =>
      findProposal(proposalId),
    listPendingClubTransferProposalsByTargetPlayerIdForUpdate: async () =>
      database.proposals.filter((proposal) => proposal.status === "pending"),
    listExpiredPendingClubTransferProposals: async ({ currentDate }: { currentDate: Date }) =>
      database.proposals.filter(
        (proposal) => proposal.status === "pending" && proposal.expiresAt < currentDate
      ),
    resolveClubTransferProposal: async (props: {
      proposalId: string;
      status: ClubTransferProposalStatus;
      resolvedAt: Date;
    }) => {
      const proposal = findProposal(props.proposalId);

      if (proposal?.status !== "pending") {
        return null;
      }

      return Object.assign(proposal, { status: props.status, resolvedAt: props.resolvedAt });
    },
  });

  const paymentOrdersRepository = await import("@/repositories/paymentOrdersRepository");
  mockModule("../repositories/paymentOrdersRepository.ts", {
    ...paymentOrdersRepository,
    getPaymentOrderByOrderNsu: async () => getPaymentOrder(),
    getPaymentOrderById: async () => getPaymentOrder(),
    getPaymentOrderByIdForUpdate: async () => getPaymentOrder(),
    isPaymentUsedByAnotherOrder: async () => false,
    markPaymentOrderAsPaid: async () => {
      database.paymentOrderStatus = "paid";
      return { id: "payment-order" };
    },
  });

  const paymentTransactionsRepository =
    await import("@/repositories/paymentTransactionsRepository");
  mockModule("../repositories/paymentTransactionsRepository.ts", {
    ...paymentTransactionsRepository,
    getPaymentTransaction: async () => null,
    getPaymentTransactionForUpdate: async () => null,
    countPaymentTransactionsOfOrder: async () => 0,
    saveReceivedPaymentTransaction: async () => {},
    saveConfirmedPaymentTransaction: async () => {},
  });

  const paymentOrderItemsRepository = await import("@/repositories/paymentOrderItemsRepository");
  mockModule("../repositories/paymentOrderItemsRepository.ts", {
    ...paymentOrderItemsRepository,
    listPaymentOrderItemsByPaymentOrderId: async () =>
      Object.entries(ITEM_TYPE_BY_ID).map(([storeItemId, type]) => ({
        storeItemId,
        type,
        quantity: 1,
        unitPriceCents: 100,
      })),
  });

  const itemUsageLogsRepository = await import("@/repositories/itemUsageLogsRepository");
  mockModule("../repositories/itemUsageLogsRepository.ts", {
    ...itemUsageLogsRepository,
    insertClubItemUsageLog: async () => {},
    insertPlayerItemUsageLog: async () => {},
  });

  const itemTransferLogsRepository = await import("@/repositories/itemTransferLogsRepository");
  mockModule("../repositories/itemTransferLogsRepository.ts", {
    ...itemTransferLogsRepository,
    insertItemTransferLog: async () => {
      database.itemTransferLogsCount += 1;
    },
  });

  const itemPurchaseLogsRepository = await import("@/repositories/itemPurchaseLogsRepository");
  mockModule("../repositories/itemPurchaseLogsRepository.ts", {
    ...itemPurchaseLogsRepository,
    insertPlayerItemPurchaseLogWithRealMoney: async () => {},
  });

  const storeItemsRepository = await import("@/repositories/storeItemsRepository");
  mockModule("../repositories/storeItemsRepository.ts", {
    ...storeItemsRepository,
    getStoreItemById: async ({ storeItemId }: { storeItemId: string }) => ({
      id: storeItemId,
      type: ITEM_TYPE_BY_ID[storeItemId],
    }),
  });

  const playerRepository = await import("@/repositories/playerRepository");
  mockModule("../repositories/playerRepository.ts", {
    ...playerRepository,
    getPlayerById: async ({ playerId }: { playerId: string }) => ({ id: playerId }),
    getPlayerIdByUserId: async () => ({ id: TARGET_PLAYER_ID }),
  });

  const clubRepository = await import("@/repositories/clubRepository");
  mockModule("../repositories/clubRepository.ts", {
    ...clubRepository,
    getClubByIdForUpdate: async ({ clubId }: { clubId: string }) => ({ id: clubId }),
  });

  const matchRepository = await import("@/repositories/matchRepository");
  mockModule("../repositories/matchRepository.ts", {
    ...matchRepository,
    getInProgressMatchByClubIdForUpdate: async () => null,
  });

  // Makes the real createAndDeliverNotification throw, always
  const playerNotificationsRepository =
    await import("@/repositories/playerNotificationsRepository");
  mockModule("../repositories/playerNotificationsRepository.ts", {
    ...playerNotificationsRepository,
    createPlayerNotification: async (props: { playerId: string; type: NotificationType }) => {
      attemptedNotifications.push({ playerId: props.playerId, type: props.type });
      throw new Error("Notification insert failed.");
    },
  });

  clubEconomy = await import("@/services/clubEconomy");
  clubTransfer = await import("@/services/clubTransfer");
  playerTransfer = await import("@/services/playerTransfer");
  paymentWebhook = await import("@/services/paymentWebhook");
  ({ createPaymentWebhookToken } = await import("@/services/paymentWebhookToken"));

  // The worker starts its interval on import, which would keep the test process open
  mock.timers.enable({ apis: ["setInterval"] });
  transferProposalExpiration = await import("@/workers/transferProposalExpiration");
  mock.timers.reset();

  mock.method(console, "log", () => {});
  consoleErrorMock = mock.method(console, "error", () => {});
});

beforeEach(() => {
  consoleErrorMock.mock.resetCalls();
  attemptedNotifications = [];
  isLeaderListDown = false;
  database = {
    memberships: [
      {
        playerId: PRESIDENT_PLAYER_ID,
        clubId: PROPOSER_CLUB_ID,
        role: "president",
        nextClubId: null,
      },
      {
        playerId: RIVAL_PRESIDENT_PLAYER_ID,
        clubId: RIVAL_CLUB_ID,
        role: "president",
        nextClubId: null,
      },
      {
        playerId: TARGET_CLUB_PRESIDENT_PLAYER_ID,
        clubId: TARGET_CLUB_ID,
        role: "president",
        nextClubId: null,
      },
      { playerId: TARGET_PLAYER_ID, clubId: TARGET_CLUB_ID, role: "player", nextClubId: null },
    ],
    proposals: [],
    itemQuantities: {},
    itemTransferLogsCount: 0,
    paymentOrderStatus: "pending",
  };
});

// Every expected notification was tried, failed, and left one log line with the player and the type
function assertFailedNotifications(
  expectedNotifications: Array<{ playerId: string; type: NotificationType }>
) {
  assert.deepEqual(attemptedNotifications, expectedNotifications);
  assert.deepEqual(
    consoleErrorMock.mock.calls.map((call) => call.arguments[0]),
    expectedNotifications.map(
      ({ playerId, type }) =>
        `[notification] failed to create notification playerId=${playerId} type=${type}`
    )
  );
}

const GIVEN_ITEM_CASES: Array<{ itemId: string; type: NotificationType }> = [
  { itemId: VIP_ITEM_ID, type: "vip_received" },
  { itemId: TRANSFER_PASS_ITEM_ID, type: "transfer_pass_received" },
  { itemId: AVATAR_ITEM_ID, type: "system" },
];

for (const { itemId, type } of GIVEN_ITEM_CASES) {
  test(`giveClubItemToPlayer succeeds and gives the item once when the ${type} notification fails`, async () => {
    database.itemQuantities[`${TARGET_CLUB_ID}:${itemId}`] = 5;

    const result = await clubEconomy.giveClubItemToPlayer({
      actorPlayerId: TARGET_CLUB_PRESIDENT_PLAYER_ID,
      targetPlayerId: TARGET_PLAYER_ID,
      clubId: TARGET_CLUB_ID,
      itemId,
      quantity: 2,
      reason: "gift",
    });

    assert.deepEqual(result, {
      clubId: TARGET_CLUB_ID,
      actorPlayerId: TARGET_CLUB_PRESIDENT_PLAYER_ID,
    });
    assert.equal(getItemQuantity(TARGET_CLUB_ID, itemId), 3);
    assert.equal(getItemQuantity(TARGET_PLAYER_ID, itemId), 2);
    assert.equal(database.itemTransferLogsCount, 1);
    assertFailedNotifications([{ playerId: TARGET_PLAYER_ID, type }]);
  });
}

test("createTransferProposal succeeds and keeps the proposal when the notification fails", async () => {
  database.itemQuantities[`${PROPOSER_CLUB_ID}:${TRANSFER_PASS_ITEM_ID}`] = 1;

  const result = await clubTransfer.createTransferProposal({
    actorPlayerId: PRESIDENT_PLAYER_ID,
    targetPlayerId: TARGET_PLAYER_ID,
    transferPassItemId: TRANSFER_PASS_ITEM_ID,
  });

  assert.deepEqual(result, { proposalId: PROPOSAL_ID });
  assert.equal(findProposal(PROPOSAL_ID)?.status, "pending");
  assert.equal(getItemQuantity(PROPOSER_CLUB_ID, TRANSFER_PASS_ITEM_ID), 0);
  assertFailedNotifications([{ playerId: TARGET_PLAYER_ID, type: "transfer_proposal_received" }]);
});

test("acceptTransferProposal succeeds and keeps the transfer when every notification fails", async () => {
  database.proposals = [
    buildProposal(PROPOSAL_ID, PROPOSER_CLUB_ID),
    buildProposal(RIVAL_PROPOSAL_ID, RIVAL_CLUB_ID),
  ];

  const result = await clubTransfer.acceptTransferProposal({
    proposalId: PROPOSAL_ID,
    targetPlayerId: TARGET_PLAYER_ID,
  });

  assert.deepEqual(result, { proposalId: PROPOSAL_ID, takesEffectNextRound: false });
  assert.equal(findMembership(TARGET_PLAYER_ID)?.clubId, PROPOSER_CLUB_ID);
  assert.equal(findProposal(PROPOSAL_ID)?.status, "accepted");
  assert.equal(findProposal(RIVAL_PROPOSAL_ID)?.status, "denied");
  assert.equal(getItemQuantity(RIVAL_CLUB_ID, TRANSFER_PASS_ITEM_ID), 1);
  assertFailedNotifications([
    { playerId: PRESIDENT_PLAYER_ID, type: "transfer_proposal_accepted" },
    { playerId: TARGET_PLAYER_ID, type: "system" },
    { playerId: RIVAL_PRESIDENT_PLAYER_ID, type: "transfer_pass_received" },
    { playerId: RIVAL_PRESIDENT_PLAYER_ID, type: "transfer_proposal_denied" },
  ]);
});

test("denyTransferProposal succeeds and refunds once when every notification fails", async () => {
  database.proposals = [buildProposal(PROPOSAL_ID, PROPOSER_CLUB_ID)];

  const result = await clubTransfer.denyTransferProposal({
    proposalId: PROPOSAL_ID,
    targetPlayerId: TARGET_PLAYER_ID,
  });

  assert.deepEqual(result, { proposalId: PROPOSAL_ID });
  assert.equal(findProposal(PROPOSAL_ID)?.status, "denied");
  assert.equal(getItemQuantity(PROPOSER_CLUB_ID, TRANSFER_PASS_ITEM_ID), 1);
  assertFailedNotifications([
    { playerId: PRESIDENT_PLAYER_ID, type: "transfer_pass_received" },
    { playerId: PRESIDENT_PLAYER_ID, type: "transfer_proposal_denied" },
  ]);
});

test("denyTransferProposal succeeds when the club leaders cannot be listed", async () => {
  database.proposals = [buildProposal(PROPOSAL_ID, PROPOSER_CLUB_ID)];
  isLeaderListDown = true;

  const result = await clubTransfer.denyTransferProposal({
    proposalId: PROPOSAL_ID,
    targetPlayerId: TARGET_PLAYER_ID,
  });

  assert.deepEqual(result, { proposalId: PROPOSAL_ID });
  assert.equal(findProposal(PROPOSAL_ID)?.status, "denied");
  assert.deepEqual(
    consoleErrorMock.mock.calls.map((call) => call.arguments[0]),
    ["transfer_pass_received", "transfer_proposal_denied"].map(
      (type) =>
        `[notification] failed to notify club leaders clubId=${PROPOSER_CLUB_ID} type=${type}`
    )
  );
});

test("useTransferPassToJoinClub succeeds and keeps the transfer when every notification fails", async () => {
  database.proposals = [buildProposal(RIVAL_PROPOSAL_ID, RIVAL_CLUB_ID)];
  database.itemQuantities[`${TARGET_PLAYER_ID}:${TRANSFER_PASS_ITEM_ID}`] = 1;

  const result = await playerTransfer.useTransferPassToJoinClub({
    userId: TARGET_USER_ID,
    destinationClubId: PROPOSER_CLUB_ID,
  });

  assert.deepEqual(result, {
    playerId: TARGET_PLAYER_ID,
    previousClubId: TARGET_CLUB_ID,
    destinationClubId: PROPOSER_CLUB_ID,
    takesEffectNextRound: false,
  });
  assert.equal(findMembership(TARGET_PLAYER_ID)?.clubId, PROPOSER_CLUB_ID);
  assert.equal(getItemQuantity(TARGET_PLAYER_ID, TRANSFER_PASS_ITEM_ID), 0);
  assert.equal(findProposal(RIVAL_PROPOSAL_ID)?.status, "denied");
  assert.equal(getItemQuantity(RIVAL_CLUB_ID, TRANSFER_PASS_ITEM_ID), 1);
  assertFailedNotifications([
    { playerId: RIVAL_PRESIDENT_PLAYER_ID, type: "transfer_pass_received" },
    { playerId: RIVAL_PRESIDENT_PLAYER_ID, type: "transfer_proposal_denied" },
  ]);
});

test("confirmInfinitePayWebhookPayment succeeds and delivers the order when every notification fails", async () => {
  const result = await paymentWebhook.confirmInfinitePayWebhookPayment({
    token: createPaymentWebhookToken(ORDER_NSU),
    payload: {
      invoice_slug: "invoice-slug",
      amount: 1000,
      transaction_nsu: "transaction-nsu",
      order_nsu: ORDER_NSU,
    },
  });

  assert.deepEqual(result, { success: true, message: null, alreadyProcessed: false });
  assert.equal(database.paymentOrderStatus, "paid");
  assert.equal(getItemQuantity(TARGET_PLAYER_ID, VIP_ITEM_ID), 1);
  assert.equal(getItemQuantity(TARGET_PLAYER_ID, TRANSFER_PASS_ITEM_ID), 1);
  assert.equal(getItemQuantity(TARGET_PLAYER_ID, AVATAR_ITEM_ID), 1);
  assertFailedNotifications([
    { playerId: TARGET_PLAYER_ID, type: "vip_received" },
    { playerId: TARGET_PLAYER_ID, type: "transfer_pass_received" },
    { playerId: TARGET_PLAYER_ID, type: "system" },
  ]);
});

test("the expiration worker keeps the refund and reports no failed expiration when every notification fails", async () => {
  database.proposals = [
    buildProposal(PROPOSAL_ID, PROPOSER_CLUB_ID, new Date(Date.now() - ONE_DAY_MS)),
  ];

  await transferProposalExpiration.runTransferProposalExpirationWorkerOnce();

  assert.equal(findProposal(PROPOSAL_ID)?.status, "expired");
  assert.equal(getItemQuantity(PROPOSER_CLUB_ID, TRANSFER_PASS_ITEM_ID), 1);
  assertFailedNotifications([
    { playerId: PRESIDENT_PLAYER_ID, type: "transfer_pass_received" },
    { playerId: PRESIDENT_PLAYER_ID, type: "transfer_proposal_denied" },
  ]);
});
