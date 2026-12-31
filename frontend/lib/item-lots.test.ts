import assert from "node:assert/strict";
import { test } from "node:test";

import { getLotExpiryText, isItemLot, type ItemLot } from "./item-lots.ts";

// 22:00 of December 30 in Brasília, already the 31st in UTC.
const CURRENT_DATE = new Date("2026-12-31T01:00:00.000Z");

function getText(expiryType: ItemLot["expiryType"], expiresAt: string | null, isExpired = false): string {
  return getLotExpiryText({ expiresAt, expiryType, quantity: 1 }, { currentDate: CURRENT_DATE, isExpired });
}

test("tells when a lot expires, in the days of Brasília", () => {
  assert.equal(getText("never", null), "não expira");
  assert.equal(getText("fixed_date", "2026-12-31T02:30:00.000Z"), "vence hoje às 23:30 (Brasília)");
  assert.equal(getText("fixed_date", "2026-12-31T12:00:00.000Z"), "vence amanhã às 09:00 (Brasília)");
  assert.equal(getText("fixed_date", "2027-01-02T02:00:00.000Z"), "vence em 2 dias (01/01/2027)");
  assert.equal(getText("fixed_date", "2027-01-30T01:00:00.000Z"), "vence em 30 dias (29/01/2027)");
});

test("a lot of a season has its date when the season has one", () => {
  assert.equal(getText("end_of_next_season", null), "vence no fim da próxima temporada");
  assert.equal(
    getText("end_of_next_season", "2027-07-18T22:00:00.000Z"),
    "vence em 200 dias (18/07/2027), no fim da temporada",
  );
});

test("the server says what expired, even when the clock of the device is late", () => {
  assert.equal(getText("fixed_date", "2027-01-02T12:00:00.000Z", true), "venceu em 02/01/2027");
  assert.equal(
    getText("end_of_next_season", "2026-12-20T12:00:00.000Z", true),
    "venceu em 20/12/2026, no fim da temporada",
  );
});

test("a date that passed is neutral until the server says that the lot expired", () => {
  assert.equal(getText("fixed_date", "2026-12-31T00:59:59.000Z"), "vencimento: 30/12/2026 às 21:59 (Brasília) (confirmando...)");
  assert.equal(getText("fixed_date", CURRENT_DATE.toISOString()), "vencimento: 30/12/2026 às 22:00 (Brasília) (confirmando...)");
  assert.equal(
    getText("end_of_next_season", "2026-12-20T12:00:00.000Z"),
    "vencimento: 20/12/2026 às 09:00 (Brasília), no fim da temporada (confirmando...)",
  );
  assert.equal(getText("fixed_date", "2026-12-20T12:00:00.000Z", true), "venceu em 20/12/2026");
});

test("knows the lots that it can read", () => {
  const lot = { expiresAt: "2027-01-02T12:00:00.000Z", expiryType: "fixed_date", quantity: 2 };

  for (const readableLot of [
    lot,
    { ...lot, expiryType: "end_of_next_season" },
    { expiresAt: null, expiryType: "end_of_next_season", quantity: 1 },
    { expiresAt: null, expiryType: "never", quantity: 1 },
  ]) {
    assert.equal(isItemLot(readableLot), true);
  }

  for (const unreadableLot of [
    null,
    "lot",
    {},
    { ...lot, expiresAt: null },
    { ...lot, expiresAt: "amanhã" },
    { ...lot, expiresAt: undefined },
    { ...lot, expiryType: "unknown" },
    { ...lot, quantity: "2" },
  ]) {
    assert.equal(isItemLot(unreadableLot), false);
  }
});
