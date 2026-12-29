import { importWithoutStartingWorker, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import {
  createClub,
  createLeague,
  createLeagueMatch,
  createPlayer,
  createSeason,
  getTransferPassItemId,
  giveClubItem,
  givePlayerItem,
  readActiveMemberships,
  readClubItemQuantity,
  readPlayerItemQuantity,
  readTransferProposal,
} from "@/integrationTests/fixtures";
import {
  acceptTransferProposal,
  cancelTransferProposal,
  createTransferProposal,
  denyTransferProposal,
} from "@/services/clubTransfer";
import { useTransferPassToJoinClub as joinClubWithTransferPass } from "@/services/playerTransfer";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const ROUND_STARTS_AT = new Date("2026-03-09T22:00:00.000Z");
const ROUND_ENDS_AT = new Date("2026-03-10T22:00:00.000Z");
const PROPOSAL_DURATION_MILLISECONDS = 3 * 24 * 60 * 60 * 1000;

let lifecycleWorker: typeof import("@/workers/matchLifecycleWorker");
let expirationWorker: typeof import("@/workers/transferProposalExpiration");
let transferPassItemId: string;
let currentClubId: string;
let buyerClubId: string;
let buyerPresidentId: string;
let targetPlayerId: string;
let targetUserId: string;

useIntegrationServices({ now: NOW });

before(async () => {
  lifecycleWorker = await importWithoutStartingWorker(
    () => import("@/workers/matchLifecycleWorker")
  );
  expirationWorker = await importWithoutStartingWorker(
    () => import("@/workers/transferProposalExpiration")
  );
});

beforeEach(async () => {
  // No Socket.IO server here, so the room syncs of the transfers only warn
  mock.method(console, "warn", () => {});
  transferPassItemId = await getTransferPassItemId();
  currentClubId = await createClub("Current");
  buyerClubId = await createClub("Buyer");
  ({ playerId: buyerPresidentId } = await createPlayer({
    clubId: buyerClubId,
    role: "president",
  }));
  ({ playerId: targetPlayerId, userId: targetUserId } = await createPlayer({
    clubId: currentClubId,
  }));
  await giveClubItem({ clubId: buyerClubId, itemId: transferPassItemId, quantity: 2 });
});

async function proposeTransfer(actorPlayerId = buyerPresidentId): Promise<string> {
  const { proposalId } = await createTransferProposal({
    actorPlayerId,
    targetPlayerId,
    transferPassItemId,
  });
  return proposalId;
}

async function createRivalProposal(): Promise<{ rivalClubId: string; proposalId: string }> {
  const rivalClubId = await createClub("Rival");
  const { playerId } = await createPlayer({ clubId: rivalClubId, role: "vice_president" });
  await giveClubItem({ clubId: rivalClubId, itemId: transferPassItemId, quantity: 1 });
  return { rivalClubId, proposalId: await proposeTransfer(playerId) };
}

async function startRoundOfCurrentClub(): Promise<void> {
  const seasonId = await createSeason({ startsAt: ROUND_STARTS_AT, endsAt: ROUND_ENDS_AT });
  const league = await createLeague({ seasonId, clubIds: [currentClubId, buyerClubId] });
  await createLeagueMatch({
    ...league,
    clubHomeId: currentClubId,
    clubAwayId: buyerClubId,
    date: ROUND_STARTS_AT,
  });
}

async function assertOnlyClub(clubId: string): Promise<void> {
  const memberships = await readActiveMemberships(targetPlayerId);
  assert.deepEqual(
    memberships.map((membership) => membership.clubId),
    [clubId]
  );
}

function readBuyerPasses(): Promise<number> {
  return readClubItemQuantity(buyerClubId, transferPassItemId);
}

test("a proposal reserves one transfer pass and expires in 3 days", async () => {
  const proposalId = await proposeTransfer();

  const proposal = await readTransferProposal(proposalId);
  assert.equal(proposal.status, "pending");
  assert.equal(proposal.expiresAt.getTime(), NOW.getTime() + PROPOSAL_DURATION_MILLISECONDS);
  assert.equal(await readBuyerPasses(), 1);
});

test("only a club leader with a transfer pass can propose, once per player", async () => {
  const { playerId: directorId } = await createPlayer({ clubId: buyerClubId, role: "director" });
  await assert.rejects(proposeTransfer(directorId), /does not have permission/);

  const results = await Promise.allSettled([proposeTransfer(), proposeTransfer()]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(await readBuyerPasses(), 1);

  const clubWithoutPassId = await createClub("No pass");
  const { playerId } = await createPlayer({ clubId: clubWithoutPassId, role: "president" });
  await assert.rejects(proposeTransfer(playerId), /does not have enough transfer pass/);
});

test("accepting between rounds moves the player and refunds the other clubs", async () => {
  const proposalId = await proposeTransfer();
  const rival = await createRivalProposal();

  const result = await acceptTransferProposal({ proposalId, targetPlayerId });

  assert.equal(result.takesEffectNextRound, false);
  await assertOnlyClub(buyerClubId);
  assert.equal((await readTransferProposal(proposalId)).status, "accepted");
  assert.equal((await readTransferProposal(rival.proposalId)).status, "denied");
  assert.equal(await readBuyerPasses(), 1);
  assert.equal(await readClubItemQuantity(rival.rivalClubId, transferPassItemId), 1);
});

test("two proposals accepted at the same time move the player once", async () => {
  const proposalId = await proposeTransfer();
  const rival = await createRivalProposal();

  const results = await Promise.allSettled([
    acceptTransferProposal({ proposalId, targetPlayerId }),
    acceptTransferProposal({ proposalId: rival.proposalId, targetPlayerId }),
  ]);

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal((await readActiveMemberships(targetPlayerId)).length, 1);
  // There were 3 passes before the proposals (2 of the buyer, 1 of the rival) and only one was used
  const rivalPasses = await readClubItemQuantity(rival.rivalClubId, transferPassItemId);
  assert.equal((await readBuyerPasses()) + rivalPasses, 2);
});

test("accepting during a round moves the player only after the round", async () => {
  await startRoundOfCurrentClub();
  const proposalId = await proposeTransfer();

  const result = await acceptTransferProposal({ proposalId, targetPlayerId });

  assert.equal(result.takesEffectNextRound, true);
  await lifecycleWorker.runMatchLifecycleWorkerOnce();
  await assertOnlyClub(currentClubId);

  mock.timers.setTime(ROUND_ENDS_AT.getTime());
  await lifecycleWorker.runMatchLifecycleWorkerOnce();
  await assertOnlyClub(buyerClubId);
});

test("denying or cancelling gives the transfer pass back once", async () => {
  const deniedProposalId = await proposeTransfer();
  const denials = await Promise.allSettled([
    denyTransferProposal({ proposalId: deniedProposalId, targetPlayerId }),
    denyTransferProposal({ proposalId: deniedProposalId, targetPlayerId }),
  ]);
  assert.equal(denials.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(await readBuyerPasses(), 2);

  const cancelledProposalId = await proposeTransfer();
  await assert.rejects(
    cancelTransferProposal({ proposalId: cancelledProposalId, actorPlayerId: targetPlayerId }),
    /Only the proposer club/
  );
  await cancelTransferProposal({
    proposalId: cancelledProposalId,
    actorPlayerId: buyerPresidentId,
  });
  assert.equal((await readTransferProposal(cancelledProposalId)).status, "cancelled");
  assert.equal(await readBuyerPasses(), 2);
});

test("an expired proposal cannot be accepted and gives the transfer pass back once", async () => {
  const proposalId = await proposeTransfer();

  mock.timers.setTime(NOW.getTime() + PROPOSAL_DURATION_MILLISECONDS);
  await expirationWorker.runTransferProposalExpirationWorkerOnce();
  assert.equal((await readTransferProposal(proposalId)).status, "pending");

  mock.timers.setTime(NOW.getTime() + PROPOSAL_DURATION_MILLISECONDS + 1);
  await assert.rejects(acceptTransferProposal({ proposalId, targetPlayerId }), /expired/);
  await Promise.all([
    expirationWorker.runTransferProposalExpirationWorkerOnce(),
    expirationWorker.runTransferProposalExpirationWorkerOnce(),
  ]);

  assert.equal((await readTransferProposal(proposalId)).status, "expired");
  assert.equal(await readBuyerPasses(), 2);
  await assertOnlyClub(currentClubId);
});

test("a player uses one own transfer pass to change club and denies the pending proposals", async () => {
  const proposalId = await proposeTransfer();
  const destinationClubId = await createClub("Destination");
  await givePlayerItem({ playerId: targetPlayerId, itemId: transferPassItemId, quantity: 1 });

  await joinClubWithTransferPass({ userId: targetUserId, destinationClubId });

  await assertOnlyClub(destinationClubId);
  assert.equal(await readPlayerItemQuantity(targetPlayerId, transferPassItemId), 0);
  assert.equal((await readTransferProposal(proposalId)).status, "denied");
  assert.equal(await readBuyerPasses(), 2);

  await assert.rejects(
    joinClubWithTransferPass({ userId: targetUserId, destinationClubId: currentClubId }),
    /does not have enough transfer pass/
  );
});
