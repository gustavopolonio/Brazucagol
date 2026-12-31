import assert from "node:assert/strict";
import { test } from "node:test";

import { mockGameRules } from "../components/rules/game-rules-data.ts";
import { ApiError, createApiClient } from "./api-client.ts";
import { createGameRulesApi, type GameRules } from "./game-rules-api.ts";

const { actions, cupSquads, currentSeason, league, rankings, rounds, seasonRecords, transfers, vip } = mockGameRules;
const PRIZE = rankings.hour[0];
const CUP = currentSeason!.cups[0];

function createTestApi(responseBody: unknown, status = 200) {
  const urls: string[] = [];
  const gameRulesApi = createGameRulesApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      urls.push(String(input));
      return Response.json(responseBody, { status });
    },
  }));

  return { gameRulesApi, urls };
}

test("reads the rules, with cups, without cups and without a season", async () => {
  const answers: GameRules[] = [
    mockGameRules,
    { ...mockGameRules, currentSeason: { cups: [], id: "season-id", name: "2026/2027" } },
    { ...mockGameRules, currentSeason: null },
  ];

  for (const answer of answers) {
    const { gameRulesApi, urls } = createTestApi(answer);

    assert.deepEqual(await gameRulesApi.getGameRules(), answer);
    assert.deepEqual(urls, ["http://api.test/game-rules"]);
  }
});

test("refuses rules with any part that it cannot read", async () => {
  const unreadableAnswers: unknown[] = [
    null,
    [],
    {},
    "rules",
    { ...mockGameRules, currentSeason: undefined },
    { ...mockGameRules, currentSeason: { ...currentSeason, cups: null } },
    { ...mockGameRules, currentSeason: { ...currentSeason, cups: [CUP, { ...CUP, usesSquads: "yes" }] } },
    { ...mockGameRules, currentSeason: { ...currentSeason, cups: [{ ...CUP, prizes: [{ ...PRIZE, coins: null }] }] } },
    { ...mockGameRules, actions: { ...actions, cooldownSeconds: { standard: 600 } } },
    { ...mockGameRules, actions: { ...actions, goalCoins: { ...actions.goalCoins, trail: "25" } } },
    { ...mockGameRules, cupSquads: { ...cupSquads, emptySquadAddsClubGoals: null } },
    { ...mockGameRules, league: { ...league, winBonus: null } },
    { ...mockGameRules, league: { ...league, divisions: [{ name: "Série A", number: 1 }] } },
    { ...mockGameRules, rankings: { ...rankings, round: [{ ...PRIZE, placement: undefined }] } },
    { ...mockGameRules, rankings: { ...rankings, season: [{ ...PRIZE, coins: -1 }] } },
    { ...mockGameRules, rounds: { ...rounds, startHour: 19.5 } },
    { ...mockGameRules, seasonRecords: [{ ...seasonRecords[0], type: "minute_goals" }] },
    { ...mockGameRules, transfers: { ...transfers, proposalLifetimeSeconds: null } },
    { ...mockGameRules, vip: { ...vip, durationsSeconds: ["3600"] } },
    { ...mockGameRules, vip: { ...vip, expiry: { ...vip.expiry, purchases: { expiryType: "soon", lifetimeSeconds: null } } } },
    {
      ...mockGameRules,
      vip: { ...vip, expiry: { ...vip.expiry, playerPrizes: { expiryType: "fixed_date", lifetimeSeconds: null } } },
    },
  ];

  for (const [index, answer] of unreadableAnswers.entries()) {
    await assert.rejects(createTestApi(answer).gameRulesApi.getGameRules(), /cannot be read/, `answer ${index}`);
  }
});

test("keeps the error of the API", async () => {
  const { gameRulesApi } = createTestApi({ error: "InternalServerError", message: "Unexpected error" }, 500);

  await assert.rejects(gameRulesApi.getGameRules(), ApiError);
});
