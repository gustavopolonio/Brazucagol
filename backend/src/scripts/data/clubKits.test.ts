import assert from "node:assert/strict";
import { test } from "node:test";
import { brazilianClubs } from "@/scripts/data/brazilianClubs";
import { clubKits } from "@/scripts/data/clubKits";
import { clubKitSchema } from "@/utils/clubKit";

const SMALLEST_CONTRAST = 2;

/** Contrast ratio of WCAG: 1 for equal colors, 21 for black and white. */
function getContrast(color: string, otherColor: string): number {
  const [darker, lighter] = [color, otherColor]
    .map((hexColor) => {
      const [red, green, blue] = [1, 3, 5].map((start) => {
        const channel = parseInt(hexColor.slice(start, start + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((luminance, otherLuminance) => luminance - otherLuminance);

  return (lighter + 0.05) / (darker + 0.05);
}

test("every kit is valid, belongs to a club and says where it was checked", () => {
  const clubNames = brazilianClubs.map((club) => club.name);

  for (const [clubName, data] of Object.entries(clubKits)) {
    assert.ok(clubNames.includes(clubName), `${clubName} is not a club`);
    assert.deepEqual(clubKitSchema.parse(data!.kit), data!.kit, clubName);
    assert.ok(data!.season && data!.confidence && data!.notes, clubName);
    assert.ok(data!.sources.length > 0, clubName);
    assert.ok(
      data!.sources.every((source) => /^https:\/\/\S+$/.test(source)),
      clubName
    );
  }
});

test("every club of Série A and Série B, and XV de Jaú, have a kit", () => {
  const clubsWithoutKit = brazilianClubs.filter(
    (club) =>
      (["A", "B"].includes(club.division) || club.name === "XV de Jaú") && !clubKits[club.name]
  );

  assert.deepEqual(clubsWithoutKit, []);
  assert.equal(Object.keys(clubKits).length, 41);
});

test("the number of the back can be read over the color or the pattern behind it", () => {
  for (const [clubName, data] of Object.entries(clubKits)) {
    const { backColor, numberColor, numberOutlineColor, pattern } = data!.kit.shirt;
    const colorsBehind =
      backColor !== null
        ? [backColor]
        : "stripes" in pattern
          ? pattern.stripes.map((stripe) => stripe.color)
          : pattern.type === "fadingHoops"
            ? [pattern.color, pattern.hoopColor]
            : [pattern.color];
    // With an outline, only the outline touches what is behind.
    const colorsAround = numberOutlineColor !== null ? [numberOutlineColor] : colorsBehind;

    for (const color of colorsAround) {
      assert.ok(
        getContrast(numberColor, color) >= SMALLEST_CONTRAST,
        `${clubName}: ${numberColor} on ${color}`
      );
    }
  }
});
