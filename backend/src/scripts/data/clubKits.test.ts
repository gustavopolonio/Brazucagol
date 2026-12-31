import assert from "node:assert/strict";
import { test } from "node:test";
import { brazilianClubs } from "@/scripts/data/brazilianClubs";
import { clubKits } from "@/scripts/data/clubKits";
import { clubKitSchema } from "@/utils/clubKit";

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
          : [pattern.color];

    assert.ok(
      numberOutlineColor !== null || !colorsBehind.includes(numberColor),
      `${clubName}: ${numberColor}`
    );
    assert.notEqual(numberOutlineColor, numberColor, clubName);
  }
});
