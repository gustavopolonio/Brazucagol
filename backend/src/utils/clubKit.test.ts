import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { clubKits } from "@/scripts/data/clubKits";
import { clubKitSchema, readClubKit, type ClubKit } from "@/utils/clubKit";

const KIT = clubKits["São Paulo"]!.kit;
const STRIPES = [
  { color: "#ffffff", width: 2 },
  { color: "#000000", width: 1 },
];

function withPattern(pattern: unknown): unknown {
  return { ...KIT, shirt: { ...KIT.shirt, pattern } };
}

function isValid(kit: unknown): boolean {
  return clubKitSchema.safeParse(kit).success;
}

test("reads a kit with each pattern as it is", () => {
  const patterns: ClubKit["shirt"]["pattern"][] = [
    { type: "solid", color: "#ffffff" },
    { type: "verticalStripes", stripes: STRIPES, repeats: 6 },
    { type: "hoops", stripes: STRIPES, repeats: 5 },
    { type: "hoops", stripes: Array(16).fill(STRIPES[0]), repeats: 1 },
    { type: "fadingHoops", color: "#ffffff", hoopColor: "#000000", repeats: 4 },
    { type: "chestBands", color: "#ffffff", bands: STRIPES, top: 0.3, height: 0.2 },
    { type: "sash", color: "#ffffff", bands: STRIPES, width: 0.3 },
    { type: "diagonalStripes", stripes: STRIPES, repeats: 5, fadeColor: "#000000" },
    { type: "diagonalStripes", stripes: STRIPES, repeats: 5, fadeColor: null },
  ];

  for (const pattern of patterns) {
    assert.deepEqual(readClubKit(withPattern(pattern)), withPattern(pattern));
  }
});

test("refuses a color that is not #rrggbb in lower case", () => {
  for (const color of [
    "#fff",
    "#FFFFFF",
    "white",
    "url(https://tracker.test)",
    "",
    null,
    undefined,
  ]) {
    assert.equal(isValid({ ...KIT, socks: { ...KIT.socks, color } }), false, String(color));
    assert.equal(isValid(withPattern({ type: "solid", color })), false, String(color));
  }
});

test("refuses a pattern that cannot be drawn", () => {
  const stripes = { type: "verticalStripes", stripes: STRIPES, repeats: 6 };
  const bands = { type: "chestBands", color: "#ffffff", bands: STRIPES, top: 0.3, height: 0.2 };
  const patterns = [
    { type: "unknown", color: "#ffffff" },
    { ...stripes, stripes: [STRIPES[0]] },
    { ...stripes, stripes: [STRIPES[0], { color: "#000000", width: 0 }] },
    { ...stripes, repeats: 0 },
    { ...stripes, repeats: 1.5 },
    { type: "hoops", stripes: Array(17).fill(STRIPES[0]), repeats: 1 },
    { type: "fadingHoops", color: "#ffffff", repeats: 4 },
    { type: "fadingHoops", color: "#ffffff", hoopColor: "#000000", repeats: 0 },
    { ...bands, bands: [] },
    { ...bands, top: 1.1 },
    { ...bands, height: 0 },
    { type: "sash", color: "#ffffff", bands: STRIPES, width: 1.1 },
    { ...stripes, type: "diagonalStripes" },
  ];

  for (const pattern of patterns) {
    assert.equal(isValid(withPattern(pattern)), false, JSON.stringify(pattern));
  }
});

test("a missing or unreadable kit is none, and an unknown field is ignored", () => {
  for (const kit of [null, undefined, {}, "kit", { ...KIT, shorts: undefined }]) {
    assert.equal(readClubKit(kit), null);
  }

  assert.deepEqual(readClubKit({ ...KIT, newField: "value" }), KIT);
});

test("is the same file as the one of the frontend", async () => {
  const readSource = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

  assert.equal(
    await readSource("./clubKit.ts"),
    await readSource("../../../frontend/lib/club-kit.ts")
  );
});
