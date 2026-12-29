import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError } from "../../lib/api-client.ts";
import {
  addSentProposal,
  canSendProposals,
  getOpenSentProposals,
  isProposalOver,
  toProposalRows,
  type SentProposal,
} from "./market-view.ts";

const ONE_DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const NOW = new Date(2027, 0, 5, 9, 30).getTime();
const CLUB = { id: "aurora-id", logoUrl: null, name: "Aurora" };

function createSentProposal(proposalId: string, daysAgo: number, proposerClubId = CLUB.id): SentProposal {
  return {
    proposalId,
    proposerClubId,
    sentTimestamp: NOW - daysAgo * ONE_DAY_MILLISECONDS,
    targetClubName: "Estrela",
    targetPlayerName: "Canhotinha10",
  };
}

test("maps the received proposals to the screen", () => {
  assert.deepEqual(
    toProposalRows([{
      createdAt: new Date(2027, 0, 5, 9, 30).toISOString(),
      expiresAt: new Date(2027, 0, 8, 9, 30).toISOString(),
      id: "proposal-id",
      proposerClub: CLUB,
    }]),
    [{
      club: { id: "aurora-id", imageUrl: undefined, name: "Aurora" },
      createdAtText: "05/01/2027, 09:30",
      expiresAtText: "08/01/2027, 09:30",
      id: "proposal-id",
    }],
  );
});

test("only the president and the vice-president can send proposals", () => {
  assert.equal(canSendProposals({ ...CLUB, role: "president" }), true);
  assert.equal(canSendProposals({ ...CLUB, role: "vice_president" }), true);
  assert.equal(canSendProposals({ ...CLUB, role: "director" }), false);
  assert.equal(canSendProposals({ ...CLUB, role: "player" }), false);
  assert.equal(canSendProposals(null), false);
});

test("lists the sent proposals of the club that may still be open, from the newest to the oldest", () => {
  const sentProposals = [
    createSentProposal("older", 2),
    createSentProposal("over", 3),
    createSentProposal("newer", 1),
    createSentProposal("of-another-club", 1, "estrela-id"),
  ];

  assert.deepEqual(
    getOpenSentProposals(sentProposals, CLUB.id, NOW).map(({ proposalId }) => proposalId),
    ["newer", "older"],
  );
});

test("forgets the sent proposals that are over when there is a new one", () => {
  const sentProposals = [createSentProposal("over", 4), createSentProposal("open", 1)];

  assert.deepEqual(
    addSentProposal(sentProposals, createSentProposal("new", 0)).map(({ proposalId }) => proposalId),
    ["open", "new"],
  );
});

test("knows when there is nothing to cancel anymore", () => {
  assert.equal(isProposalOver(new ApiError({ serverMessage: "Transfer proposal is already resolved.", status: 400 })), true);
  assert.equal(isProposalOver(new ApiError({ serverMessage: "Transfer proposal not found.", status: 404 })), true);
  assert.equal(isProposalOver(new ApiError({ serverMessage: "Unexpected error", status: 500 })), false);
  assert.equal(isProposalOver(new TypeError("unexpected")), false);
});
