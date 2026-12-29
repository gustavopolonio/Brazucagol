import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDaysKeepingRoundStart,
  getRoundEndDate,
  toRoundStartDate,
  toZonedDayKey,
  toZonedHourKey,
} from "@/utils";

// São Paulo is 3 hours behind UTC
test("hour and day keys follow the São Paulo time", () => {
  assert.equal(toZonedHourKey(new Date("2026-03-10T15:59:59.999Z")), "2026031012");
  assert.equal(toZonedHourKey(new Date("2026-03-10T16:00:00.000Z")), "2026031013");
  assert.equal(toZonedHourKey(new Date("2027-01-01T02:30:00.000Z")), "2026123123");
  assert.equal(toZonedDayKey(new Date("2027-01-01T02:30:00.000Z")), "2026-12-31");
});

test("a round starts at 19:00 in São Paulo and lasts 24 hours", () => {
  const roundStartsAt = toRoundStartDate(new Date("2026-03-10T02:30:00.000Z")); // March 9 there

  assert.equal(roundStartsAt.toISOString(), "2026-03-09T22:00:00.000Z");
  assert.equal(getRoundEndDate(roundStartsAt).toISOString(), "2026-03-10T22:00:00.000Z");
  assert.equal(
    addDaysKeepingRoundStart({ date: roundStartsAt, daysToAdd: 23 }).toISOString(),
    "2026-04-01T22:00:00.000Z"
  );
});
