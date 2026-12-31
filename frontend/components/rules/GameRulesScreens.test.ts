/** `/regras` and `/premiacoes` show what the API answered, and nothing from the app when it did not answer. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { CupPrizes, GameRules } from "../../lib/game-rules-api.ts";
import type { ServerData } from "../../lib/server-list.ts";
import { mockGameRules } from "./game-rules-data.ts";

const testGlobal = globalThis as unknown as { testContent: ServerData<GameRules> };

// The screens are the real ones, without the request. Every modal is open.
registerComponentLoader({
  "@/components/awards/SeasonRecords": "export const SeasonRecords = () => null;",
  "@/components/rules/useGameRules":
    "export const useGameRules = () => ({ content: globalThis.testContent, reload: () => {} });",
  "@/components/ui/Modal": "export const Modal = ({ children, description }) => [description, children];",
});
const { RulesPage } = await import("./RulesPage.tsx");
const { AwardsPage } = await import("../awards/AwardsPage.tsx");

const DAY_SECONDS = 24 * 60 * 60;
const CUP: CupPrizes = {
  id: "cup-id",
  name: "Copa Nova",
  prizes: [{ coins: 4_321, placement: 1, vipDurationSeconds: DAY_SECONDS, vipQuantity: 9 }],
  usesSquads: true,
};

/** The text of the screen, with one space in place of each tag. */
function render(screen: ComponentType, gameRules?: GameRules): string {
  if (gameRules) {
    testGlobal.testContent = { data: gameRules, status: "ready" };
  }

  return renderToStaticMarkup(createElement(screen)).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

function withCups(cups: CupPrizes[]): GameRules {
  return { ...mockGameRules, currentSeason: { cups, id: "season-id", name: "2030/2031" } };
}

beforeEach(() => {
  testGlobal.testContent = { data: mockGameRules, status: "ready" };
});

test("/regras has the rules of the VIP, of the squads and of the other cups", () => {
  const text = render(RulesPage);

  assert.match(text, /tentar cada um a cada 10 minutos/);
  assert.match(text, /caem para 5 minutos/);
  assert.match(text, /no máximo 21 dias de VIP ativo/);
  assert.match(text, /nos rankings e nos recordes vencem 30 dias depois de recebidos/);
  assert.match(text, /prêmios do clube vencem no fim da temporada seguinte à do prêmio/);
  assert.match(text, /Os comprados não vencem/);
  assert.match(text, /Cada VIP tem a sua duração: 15min, 30min, 1h, .* e 15 dias/);
  assert.match(text, /4 divisões \(Série A, Série B, Série C e Série D\) com 20 clubes cada.* em 38 rodadas/);
  assert.match(text, /a administração pode criar outras/);
  assert.match(text, /escala até 11 jogadores.*nenhum gol soma\. Na temporada atual: Copa Brazuca e Copa da Amizade\./);
  assert.match(text, /começa com 1 passe grátis.*Você tem 3 dias para responder/);
  assert.match(text, /cada vitória rende ao clube 1\.000 moedas e 1 VIP de 6h, e cada empate, 500 moedas e 1 VIP de 3h/);
});

test("/regras changes with the answer of the server", () => {
  const { actions, league, rankings, vip } = mockGameRules;
  const text = render(RulesPage, {
    ...withCups([CUP, { ...CUP, id: "other-cup-id", name: "Copa Aberta", usesSquads: false }]),
    actions: { cooldownSeconds: { standard: 720, vip: 90 }, goalCoins: { ...actions.goalCoins, trail: 77 } },
    cupSquads: { emptySquadAddsClubGoals: true, maxPlayers: 7 },
    league: { ...league, clubsPerDivision: 10, winBonus: { ...league.winBonus, coins: 2_222 } },
    rankings: { ...rankings, hour: rankings.hour.slice(0, 2) },
    transfers: { initialPassQuantity: 0, proposalLifetimeSeconds: 5 * DAY_SECONDS },
    vip: {
      durationsSeconds: [],
      expiry: { ...vip.expiry, playerPrizes: { expiryType: "fixed_date", lifetimeSeconds: 12 * DAY_SECONDS } },
      maxActiveSeconds: 14 * DAY_SECONDS,
    },
  });

  assert.match(text, /a cada 12 minutos/);
  assert.match(text, /caem para 1 minuto e 30 segundos/);
  assert.match(text, /tiki-taka 77/);
  assert.match(text, /no máximo 14 dias/);
  assert.match(text, /vencem 12 dias depois/);
  assert.doesNotMatch(text, /Cada VIP tem a sua duração/);
  assert.match(text, /com 10 clubes cada.* em 18 rodadas/);
  assert.match(text, /Copas da temporada 2030\/2031: Copa Nova e Copa Aberta\./);
  assert.match(text, /até 7 jogadores.*todos os gols somam\. Na temporada atual: Copa Nova\./);
  assert.doesNotMatch(text, /passe grátis/);
  assert.match(text, /Você tem 5 dias para responder/);
  assert.match(text, /da hora \(top 2\)/);
  assert.match(text, /2\.222 moedas/);
});

test("/premiacoes shows the prizes of each ranking, division and cup", () => {
  const text = render(AwardsPage);

  assert.match(text, /top 3 artilheiros de cada hora/);
  assert.match(text, /1º 1 VIP de 1h 150 moedas 2º 1 VIP de 30min 90 moedas 3º 1 VIP de 15min 60 moedas/);
  assert.match(text, /10º 1 VIP de 12h 4\.500 moedas/);
  assert.match(text, /Recorde da rodada[^.]*2 VIPs de 1 dia 20\.000 moedas/);
  assert.match(text, /Bônus por empate na liga, para cada clube 1 VIP de 3h 500 moedas/);
  assert.match(text, /Série D Colocação VIP Moedas 1º 5 VIPs de 1 dia 20\.000 moedas/);
  assert.match(text, /Copa com escalação Copa Brazuca Colocação VIP Moedas 1º 50 VIPs de 1 dia 150\.000 moedas/);
  assert.match(text, /Copa Copa do Brasil/);
  assert.match(text, /Copa Relâmpago Colocação VIP Moedas 1º - 30\.000 moedas/);
  assert.match(text, /Copa com escalação Copa da Amizade Não paga prêmios\./);
  assert.match(text, /vencem 30 dias depois de recebidos\. Você pode ter no máximo 21 dias/);
  assert.match(text, /vencem no fim da temporada seguinte à do prêmio/);
});

test("/premiacoes changes with a prize or with the rules of a cup", () => {
  const { rankings } = mockGameRules;
  const [firstPrize, ...otherPrizes] = rankings.hour;
  const text = render(AwardsPage, {
    ...withCups([CUP]),
    rankings: { ...rankings, hour: [{ ...firstPrize, coins: 777, vipQuantity: 2 }, ...otherPrizes] },
  });

  assert.match(text, /1º 2 VIPs de 1h 777 moedas/);
  assert.match(text, /Copa com escalação Copa Nova Colocação VIP Moedas 1º 9 VIPs de 1 dia 4\.321 moedas/);
  assert.doesNotMatch(text, /Copa Brazuca|Copa do Brasil/);
});

test("says that there are no cups, or no season yet", () => {
  assert.match(render(AwardsPage, withCups([])), /A temporada 2030\/2031 não tem copas/);
  assert.match(render(RulesPage), /A temporada 2030\/2031 não tem copas.*Nenhuma copa da temporada atual usa escalação/);

  assert.match(render(AwardsPage, { ...mockGameRules, currentSeason: null }), /Ainda não há temporada marcada/);
  const rulesText = render(RulesPage);
  assert.match(rulesText, /Ainda não há temporada marcada/);
  assert.doesNotMatch(rulesText, /temporada atual/);
});

test("without an answer there are no values, and the player can try again", () => {
  for (const screen of [RulesPage, AwardsPage]) {
    testGlobal.testContent = { status: "loading" };
    const loadingText = render(screen);
    assert.match(loadingText, /Carregando\.\.\./);

    testGlobal.testContent = {
      failure: { isSessionRefused: false, message: "Não foi possível carregar as regras e os prêmios." },
      status: "failed",
    };
    const failedText = render(screen);
    assert.match(failedText, /Não foi possível carregar as regras e os prêmios\. Tentar novamente/);

    for (const text of [loadingText, failedText]) {
      assert.doesNotMatch(text, /moedas/);
    }
  }

  assert.match(render(RulesPage), /É proibido/);
});
