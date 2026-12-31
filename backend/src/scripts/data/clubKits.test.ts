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
    assert.ok(data!.season && data!.notes, clubName);
    assert.ok(data!.sources.length > 0, clubName);
    assert.ok(
      data!.sources.every((source) => source.startsWith("https://")),
      clubName
    );
  }
});
