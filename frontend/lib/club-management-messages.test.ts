import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { getClubManagementErrorFeedback, type ClubManagementAction } from "./club-management-messages.ts";

const ROUTES_BY_ACTION: Record<ClubManagementAction, string> = {
  assignRole: 'post("/clubs/:clubId/roles/assign"',
  buyItem: 'post("/clubs/:clubId/items/purchase"',
  claimPresidency: 'post("/clubs/:clubId/presidency/claim"',
  giveItem: 'post("/clubs/:clubId/items/give"',
  removeOwnRole: 'post("/clubs/:clubId/roles/self-remove"',
  removeRole: 'post("/clubs/:clubId/roles/remove"',
  resignPresidency: 'post("/clubs/:clubId/presidency/resign"',
  setCupSquad: 'put("/clubs/:clubId/cups/:competitionId/squad"',
};

const clubRoutes = readFileSync(new URL("../../backend/src/routes/clubs.ts", import.meta.url), "utf8");

/** The refusals in the code of the route, which are the only texts there that end with a period. */
function getServerMessages(routeStart: string): string[] {
  const routeIndex = clubRoutes.indexOf(routeStart);
  assert.notEqual(routeIndex, -1, routeStart);
  const nextRouteIndex = clubRoutes.indexOf("fastify.", routeIndex);
  const route = clubRoutes.slice(routeIndex, nextRouteIndex === -1 ? undefined : nextRouteIndex);

  return [...route.matchAll(/"([^"\n]+\.)"/g)].map(([, serverMessage]) => serverMessage);
}

function getErrorText(action: ClubManagementAction, status: number, serverMessage: string | null): string {
  const { text, tone } = getClubManagementErrorFeedback(action, new ApiError({ serverMessage, status }));
  assert.equal(tone, "error");

  return text;
}

test("explains every refusal of the backend, and never shows its text", () => {
  for (const [action, routeStart] of Object.entries(ROUTES_BY_ACTION) as [ClubManagementAction, string][]) {
    const serverMessages = getServerMessages(routeStart);
    const unknownResultText = getErrorText(action, 500, "InternalServerError");
    assert.ok(serverMessages.length >= 4, action);

    for (const serverMessage of serverMessages) {
      const text = getErrorText(action, 400, serverMessage);

      assert.notEqual(text, serverMessage);
      assert.notEqual(text, unknownResultText, `${action}: ${serverMessage}`);
    }
  }
});

test("without a clear answer, says that the action may have been done", () => {
  const unknownResultText =
    "Não foi possível confirmar a entrega do item. Confira as movimentações do clube antes de tentar de novo.";

  assert.equal(getErrorText("giveItem", NO_RESPONSE_STATUS, null), unknownResultText);
  assert.equal(getErrorText("giveItem", 500, "duplicate key value"), unknownResultText);
  assert.equal(getErrorText("giveItem", 400, "constructor"), unknownResultText);
  assert.equal(getClubManagementErrorFeedback("giveItem", new Error("secret")).text, unknownResultText);
});

test("says that the session ended", () => {
  assert.equal(getErrorText("claimPresidency", 401, "Unauthorized"), "Sua sessão terminou. Entre novamente.");
});
