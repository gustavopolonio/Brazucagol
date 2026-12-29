import assert from "node:assert/strict";
import { test } from "node:test";

import type { ClubSentProposal } from "../../../lib/club-management-api.ts";
import type { CupMatch, CupRound } from "../../../lib/competitions-api.ts";
import {
  canManageItem,
  canManageRole,
  getManageableRoles,
  getMembersWithRole,
  getProposalStatusText,
  isClubPlaying,
  parseQuantity,
  sortMembersByName,
  toClubMovements,
} from "./management-view.ts";

test("the roles that each role manages are the ones of the backend", () => {
  assert.deepEqual(getManageableRoles("president"), ["vice_president", "director", "captain"]);
  assert.deepEqual(getManageableRoles("vice_president"), ["director", "captain"]);

  for (const viewerRole of ["director", "captain", "player", null]) {
    assert.deepEqual(getManageableRoles(viewerRole), []);
  }

  assert.equal(canManageRole("president", "president"), false);
  assert.equal(canManageRole("president", "player"), false);
  assert.equal(canManageRole("vice_president", "vice_president"), false);
  assert.equal(canManageRole("vice_president", "captain"), true);
});

test("a director manages the items of the club, but not its VIPs", () => {
  assert.equal(canManageItem("vice_president", "vip"), true);
  assert.equal(canManageItem("director", "vip"), false);
  assert.equal(canManageItem("director", "transfer_pass"), true);
  assert.equal(canManageItem("captain", "transfer_pass"), false);
  assert.equal(canManageItem(null, "transfer_pass"), false);
});

test("orders the members by name, and the ones with a role by role", () => {
  const members = sortMembersByName([
    { id: "1", name: "Zico", role: "director" },
    { id: "2", name: "Édson", role: "player" },
    { id: "3", name: "Fio", role: "president" },
    { id: "4", name: "Ana", role: "director" },
  ] as const);

  assert.deepEqual(members.map(({ name }) => name), ["Ana", "Édson", "Fio", "Zico"]);
  assert.deepEqual(getMembersWithRole(members).map(({ name }) => name), ["Fio", "Ana", "Zico"]);
});

test("accepts only whole numbers from 1 to the most that is available", () => {
  assert.equal(parseQuantity("1", 3), 1);
  assert.equal(parseQuantity("3", 3), 3);

  for (const text of ["", "0", "4", "-1", "1.5", "1,5", "1e1", " 2", "dois"]) {
    assert.equal(parseQuantity(text, 3), null, text);
  }
});

test("joins the items given and the purchases, from the newest to the oldest", () => {
  const purchase = {
    id: "coins",
    name: "Passe",
    paymentMethod: "coins",
    purchasedAt: "2026-12-02T12:00:00.000Z",
    quantity: 2,
    unitPrice: 35_000,
  } as const;
  const movements = toClubMovements(
    [
      {
        createdAt: "2026-12-03T12:00:00.000Z",
        id: "gift",
        name: "VIP 7 dias",
        playerName: "Craque",
        quantity: 1,
        reason: "Artilheiro",
      },
    ],
    [
      purchase,
      { ...purchase, id: "money", paymentMethod: "real_money", purchasedAt: "2026-12-04T12:00:00.000Z", unitPrice: 499 },
    ],
  );

  assert.deepEqual(movements.map(({ id }) => id), ["money", "gift", "coins"]);
  // `Intl` puts a no-break space after the symbol.
  assert.equal(movements[0].costText?.replace("\u00a0", " "), "R$ 9,98");
  assert.deepEqual(movements[1], {
    costText: null,
    date: new Date("2026-12-03T12:00:00.000Z"),
    description: "VIP 7 dias x1",
    id: "gift",
    reason: "Artilheiro",
    title: "Para Craque",
  });
  assert.equal(movements[2].costText, "70.000 moedas");
});

test("a proposal past its deadline is not waiting for an answer anymore", () => {
  const proposal: ClubSentProposal = {
    createdAt: "2026-12-01T12:00:00.000Z",
    expiresAt: "2026-12-04T12:00:00.000Z",
    id: "proposal",
    status: "pending",
    targetPlayer: { id: "player", name: "Craque" },
  };

  assert.equal(getProposalStatusText(proposal, new Date("2026-12-04T11:59:59.000Z")), "Aguardando resposta");
  assert.equal(getProposalStatusText(proposal, new Date("2026-12-04T12:00:00.000Z")), "Prazo encerrado");
  assert.equal(
    getProposalStatusText({ ...proposal, status: "accepted" }, new Date("2026-12-05T12:00:00.000Z")),
    "Aceita",
  );
});

test("the club is playing only during one of its own matches", () => {
  function createRounds(status: CupMatch["status"], homeClubId: string | null): CupRound[] {
    const home = {
      club: homeClubId === null ? null : { id: homeClubId, logoUrl: null, name: "Clube" },
      fromMatch: null,
    };

    return [
      {
        matches: [
          {
            away: { club: null, fromMatch: null },
            awayGoals: 0,
            date: null,
            home,
            homeGoals: 0,
            id: "match",
            isThirdPlace: false,
            matchNumber: 1,
            side: "A",
            status,
            winnerClub: null,
          },
        ],
        slug: "final",
        totalClubs: 2,
      },
    ];
  }

  assert.equal(isClubPlaying(createRounds("in_progress", "club"), "club"), true);
  assert.equal(isClubPlaying(createRounds("in_progress", "other-club"), "club"), false);
  assert.equal(isClubPlaying(createRounds("in_progress", null), "club"), false);
  assert.equal(isClubPlaying(createRounds("pending", "club"), "club"), false);
  assert.equal(isClubPlaying(createRounds("finished", "club"), "club"), false);
  assert.equal(isClubPlaying([], "club"), false);
});
