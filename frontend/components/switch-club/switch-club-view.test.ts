import assert from "node:assert/strict";
import { test } from "node:test";

import { getRoleLossText, getSwitchClubBlockText, toSwitchClubData } from "./switch-club-view.ts";

const CLUB = { id: "aurora-id", logoUrl: "https://crests.test/aurora.png", name: "Aurora" };
const OTHER_CLUB = { id: "estrela-id", logoUrl: "javascript:alert(1)", name: "Estrela" };

test("maps the player and the clubs of the API to the screen, with only http(s) crests", () => {
  assert.deepEqual(
    toSwitchClubData(
      { club: { ...CLUB, role: "captain" }, nextClub: OTHER_CLUB, transferPassesCount: 2 },
      [{ ...CLUB, region: "SP" }, { ...OTHER_CLUB, region: null }],
    ),
    {
      clubs: [
        { description: "SP", id: "aurora-id", imageUrl: "https://crests.test/aurora.png", name: "Aurora" },
        { description: undefined, id: "estrela-id", imageUrl: undefined, name: "Estrela" },
      ],
      currentClub: { id: "aurora-id", imageUrl: "https://crests.test/aurora.png", name: "Aurora" },
      currentClubRole: "captain",
      nextClubName: "Estrela",
      transferPassesCount: 2,
    },
  );
});

test("a player without club cannot switch, nor one with a scheduled transfer", () => {
  const withoutClub = toSwitchClubData({ club: null, nextClub: null, transferPassesCount: 1 }, []);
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
