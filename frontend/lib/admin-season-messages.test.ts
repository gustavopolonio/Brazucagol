import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { getSeasonErrorText, getSeasonPreviewErrorText, isRolloverBlock } from "./admin-season-messages.ts";
import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";

const UNKNOWN_REFUSAL_TEXT = /a temporada mudou/;

function createError(status: number, code = "ServerError"): ApiError {
  return new ApiError({ responseBody: { error: code, message: "Internal detail" }, serverMessage: "Internal detail", status });
}

/** The codes are read from the source of the backend, so that a new one cannot be forgotten here. */
function readBackendCodes(): string[] {
  const errorSource = readFileSync(new URL("../../backend/src/services/seasonAdministrationError.ts", import.meta.url), "utf8");
  const routesSource = readFileSync(new URL("../../backend/src/routes/adminSeasons.ts", import.meta.url), "utf8");
  const rolloverSource = routesSource.slice(routesSource.indexOf("const ROLLOVER_NOT_READY_MESSAGES"));

  return [
    ...Array.from(errorSource.matchAll(/^ {2}(\w+): 409,$/gm), ([, code]) => code),
    ...Array.from(rolloverSource.slice(0, rolloverSource.indexOf("};")).matchAll(/^ {2}(\w+): "/gm), ([, code]) => code),
    "already_rolled_over",
  ];
}

test("every 409 of the backend has its own reason, and never the text of the server", () => {
  const codes = readBackendCodes();
  assert.ok(codes.length > 20, codes.join());

  for (const code of codes) {
    for (const getText of [getSeasonErrorText, getSeasonPreviewErrorText]) {
      const text = getText("deleteSeason", createError(409, code));

      assert.doesNotMatch(text, UNKNOWN_REFUSAL_TEXT, code);
      assert.doesNotMatch(text, /Internal detail|_/, code);
    }
  }

  assert.match(getSeasonErrorText("deleteSeason", createError(409, "new_code")), UNKNOWN_REFUSAL_TEXT);
});

test("the number of clubs is explained for the league and for a cup", () => {
  const error = createError(409, "unexpected_clubs_count");

  assert.match(getSeasonErrorText("createLeague", error), /exatamente 80 clubes/);
  assert.match(getSeasonErrorText("createCup", error), /2 a 128 clubes/);
});

test("only the block of the rollover asks for skipRollover", () => {
  assert.equal(isRolloverBlock(createError(409, "season_would_block_rollover")), true);
  assert.equal(isRolloverBlock(createError(409, "season_dates_overlap")), false);
  assert.equal(isRolloverBlock(new Error("season_would_block_rollover")), false);
});

test("without a clear answer, an action may have been done but a preview never was", () => {
  for (const error of [createError(NO_RESPONSE_STATUS), createError(500), new Error("Unexpected")]) {
    assert.match(getSeasonErrorText("startSeason", error), /Confira a lista antes de tentar de novo/);
    assert.match(getSeasonPreviewErrorText("startSeason", error), /Nada foi salvo/);
  }
});

test("says when the session ended or is not of an admin", () => {
  assert.match(getSeasonPreviewErrorText("createCup", createError(401)), /sessão terminou/);
  assert.match(getSeasonErrorText("createCup", createError(403)), /não tem permissão/);
});
