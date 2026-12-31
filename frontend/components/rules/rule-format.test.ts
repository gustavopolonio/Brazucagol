import assert from "node:assert/strict";
import { test } from "node:test";

import { formatDuration, formatPrize, formatShortDuration, formatVipExpiry, formatVips } from "./rule-format.ts";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

test("writes a duration for a sentence and for a table", () => {
  const expectedTexts: [number, string, string][] = [
    [40, "40 segundos", "40s"],
    [MINUTE, "1 minuto", "1min"],
    [10 * MINUTE, "10 minutos", "10min"],
    [90 * MINUTE, "1 hora e 30 minutos", "1h 30min"],
    [12 * HOUR, "12 horas", "12h"],
    [DAY, "1 dia", "1 dia"],
    [36 * HOUR, "1 dia e 12 horas", "1 dia 12h"],
    [21 * DAY, "21 dias", "21 dias"],
    [0, "0 segundos", "0s"],
  ];

  for (const [seconds, text, shortText] of expectedTexts) {
    assert.equal(formatDuration(seconds), text);
    assert.equal(formatShortDuration(seconds), shortText);
  }
});

test("leaves out of a prize what it does not have", () => {
  assert.equal(formatPrize({ coins: 1_000, vipDurationSeconds: 6 * HOUR, vipQuantity: 1 }), "1.000 moedas e 1 VIP de 6h");
  assert.equal(formatPrize({ coins: 1, vipDurationSeconds: DAY, vipQuantity: 0 }), "1 moeda");
  assert.equal(formatPrize({ coins: 0, vipDurationSeconds: DAY, vipQuantity: 3 }), "3 VIPs de 1 dia");
  assert.equal(formatPrize({ coins: 0, vipDurationSeconds: DAY, vipQuantity: 0 }), "nenhum prêmio");
  assert.equal(formatVips({ coins: 5, vipDurationSeconds: DAY, vipQuantity: 0 }), null);
});

test("says when the VIPs expire", () => {
  assert.equal(formatVipExpiry({ expiryType: "never", lifetimeSeconds: null }), "não vencem");
  assert.equal(
    formatVipExpiry({ expiryType: "end_of_next_season", lifetimeSeconds: null }),
    "vencem no fim da temporada seguinte à do prêmio",
  );
  assert.equal(formatVipExpiry({ expiryType: "fixed_date", lifetimeSeconds: 30 * DAY }), "vencem 30 dias depois de recebidos");
});
