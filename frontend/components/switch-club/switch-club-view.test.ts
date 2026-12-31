import assert from "node:assert/strict";
import { test } from "node:test";

import type { StoreCatalogItem } from "../../lib/store-api.ts";
import {
  getRoleLossText,
  getSwitchClubBlockText,
  getTransferPassBlockText,
  toSwitchClubData,
  toTransferPassOffer,
} from "./switch-club-view.ts";

const CLUB = { id: "aurora-id", logoUrl: "https://crests.test/aurora.png", name: "Aurora" };
const OTHER_CLUB = { id: "estrela-id", logoUrl: "javascript:alert(1)", name: "Estrela" };
const TRANSFER_PASS: StoreCatalogItem = {
  coinPrice: 35_000,
  durationSeconds: null,
  id: "pass-id",
  name: "Passe de transferência",
  realMoneyPriceCents: 499,
  type: "transfer_pass",
};

test("maps the player and the clubs of the API to the screen, with only http(s) crests", () => {
  assert.deepEqual(
    toSwitchClubData(
      { club: { ...CLUB, role: "captain" }, nextClub: OTHER_CLUB, transferPassesCount: 2 },
      [{ ...CLUB, region: "SP" }, { ...OTHER_CLUB, region: null }],
      { status: "notForSale" },
    ),
    {
      clubs: [
        { description: "SP", id: "aurora-id", imageUrl: "https://crests.test/aurora.png", name: "Aurora" },
        { description: undefined, id: "estrela-id", imageUrl: undefined, name: "Estrela" },
      ],
      currentClub: { id: "aurora-id", imageUrl: "https://crests.test/aurora.png", name: "Aurora" },
      currentClubRole: "captain",
      nextClubName: "Estrela",
      transferPassOffer: { status: "notForSale" },
      transferPassesCount: 2,
    },
  );
});

test("a player without club cannot switch, nor one with a scheduled transfer", () => {
  const withoutClub = toSwitchClubData({ club: null, nextClub: null, transferPassesCount: 1 }, [], {
    status: "unavailable",
  });
  const currentClub = { id: "aurora-id", name: "Aurora" };

  assert.equal(withoutClub.currentClub, null);
  assert.match(getSwitchClubBlockText(withoutClub) ?? "", /precisa estar em um clube/);
  assert.match(getSwitchClubBlockText({ currentClub, nextClubName: "Estrela" }) ?? "", /passa a ser Estrela/);
  assert.equal(getSwitchClubBlockText({ currentClub, nextClubName: null }), null);
});

test("warns who would lose a role in the club", () => {
  assert.match(getRoleLossText("vice_president") ?? "", /cargo de vice-presidente/);
  assert.equal(getRoleLossText("player"), null);
  assert.equal(getRoleLossText(null), null);
});

test("offers the pass of the store only to who has the coins", () => {
  const vip = { ...TRANSFER_PASS, coinPrice: 10, id: "vip-id", type: "vip" };
  const offer = toTransferPassOffer([vip, TRANSFER_PASS], 35_000);

  assert.deepEqual(offer, { coins: 35_000, item: TRANSFER_PASS, status: "onSale" });
  assert.equal(getTransferPassBlockText(offer), null);
  assert.match(getTransferPassBlockText(toTransferPassOffer([TRANSFER_PASS], 34_000)) ?? "", /faltam 1\.000 moedas/);
});

test("tells why the pass cannot be bought", () => {
  const notForSaleOffers = [toTransferPassOffer([], 50_000), toTransferPassOffer([{ ...TRANSFER_PASS, coinPrice: null }], 50_000)];

  for (const offer of notForSaleOffers) {
    assert.deepEqual(offer, { status: "notForSale" });
    assert.match(getTransferPassBlockText(offer) ?? "", /não está à venda/);
  }

  assert.match(getTransferPassBlockText({ status: "unavailable" }) ?? "", /Não foi possível carregar/);
});
