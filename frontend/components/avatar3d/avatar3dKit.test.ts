import assert from "node:assert/strict";
import { test } from "node:test";

import { readClubKit, type ClubKit } from "../../lib/club-kit.ts";
import { DEFAULT_CLUB_KIT } from "./avatar3dConfig.ts";
import { toAvatar3dKit } from "./avatar3dKit.ts";
import { removeWhiteBox } from "./crestImage.ts";

const KIT: ClubKit = { ...DEFAULT_CLUB_KIT, socks: { bandColor: "#ffffff", color: "#112233" } };
const LOGO_URL = "https://crests.test/club.png";

test("the default kit is one that the API could send", () => {
  assert.deepEqual(readClubKit(DEFAULT_CLUB_KIT), DEFAULT_CLUB_KIT);
});

test("wears the kit of the club with its crest", () => {
  assert.deepEqual(toAvatar3dKit({ kit: KIT, logoUrl: LOGO_URL }), { ...KIT, crestUrl: LOGO_URL });
});

test("a kit without a crest that can be shown has none, not the generic one", () => {
  for (const logoUrl of [null, "javascript:alert(1)"]) {
    assert.equal(toAvatar3dKit({ kit: KIT, logoUrl }).crestUrl, null);
  }
});

test("wears the default kit without a club and in a club without a kit", () => {
  assert.equal(toAvatar3dKit(null), DEFAULT_CLUB_KIT);
  assert.equal(toAvatar3dKit({ kit: null, logoUrl: LOGO_URL }), DEFAULT_CLUB_KIT);
});

const COLORS: Record<string, number[]> = { ".": [0, 0, 0, 0], b: [10, 20, 30, 255], w: [255, 255, 255, 255] };

/** Each letter is one pixel: "w" is white, "b" is the blue of the crest and "." is transparent. */
function removeBoxOf(rows: string[]): string[] {
  const width = rows[0].length;
  const pixels = new Uint8ClampedArray([...rows.join("")].flatMap((letter) => COLORS[letter]));
  removeWhiteBox(pixels, width, rows.length);

  return rows.map((row, rowIndex) =>
    [...row].map((letter, column) => (pixels[(rowIndex * width + column) * 4 + 3] === 0 ? "." : letter)).join(""),
  );
}

test("takes the white box out of a crest and keeps the white inside of it", () => {
  assert.deepEqual(removeBoxOf(["wwwww", "wbbbw", "wbwbw", "wbbbw", "wwwww"]), [".....", ".bbb.", ".bwb.", ".bbb.", "....."]);
});

test("does not change a crest without a white box", () => {
  for (const rows of [["..b..", ".bwb.", "..b.."], ["bwwwb", "wwwww", "bwwwb"], ["wwww", "wbbw", "www."]]) {
    assert.deepEqual(removeBoxOf(rows), rows);
  }
});
