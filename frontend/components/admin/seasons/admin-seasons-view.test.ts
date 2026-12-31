import assert from "node:assert/strict";
import { test } from "node:test";

import type { AdminSeason, CupRules, SeasonCompetition, SeasonRound } from "@/lib/admin-seasons-api";

import {
  canChangeSquadRule,
  getCalendarSummary,
  getCalendarTexts,
  getChangedCupRules,
  getCupKinds,
  getCupPhases,
  getCupRulesTexts,
  getNewCupFormErrors,
  getPrizesError,
  getSeasonAbilities,
  getSeasonDatesText,
  getSeasonNameError,
  hasUnpaidThirdPrize,
  OTHER_CUP,
  parseStartDateInput,
  shuffle,
  toCupRulesFormValues,
  toDateInput,
  toNewCup,
  toNewCupFormValues,
  type NewCupFormValues,
} from "./admin-seasons-view.ts";

const CUP_RULES: CupRules = {
  prizes: [{ coins: 1_500, vipQuantity: 1 }, { coins: 0, vipQuantity: 2 }],
  repeatInNextSeason: false,
  usesSquads: true,
};
const LEAGUE: SeasonCompetition = {
  cupRules: null,
  finishedMatches: 0,
  id: "league-id",
  name: "Campeonato Brasileiro",
  status: "draft",
  totalMatches: 1520,
  type: "league",
};
const CUP: SeasonCompetition = { ...LEAGUE, cupRules: CUP_RULES, id: "cup-id", name: "Copa do Brasil", type: "cup" };
const DRAFT: AdminSeason = {
  competitions: [LEAGUE, CUP],
  endsAt: null,
  id: "season-id",
  name: "2026/2027",
  nextSeasonId: null,
  startsAt: null,
  status: "draft",
};
const EMPTY_PRIZE = { coins: "", vipQuantity: "" };
const OTHER_CUP_VALUES: NewCupFormValues = {
  ...toNewCupFormValues(OTHER_CUP),
  name: " Copa de Verão ",
  prizes: [{ coins: "1000", vipQuantity: "" }, EMPTY_PRIZE, EMPTY_PRIZE],
};

function getAbilityNames(season: AdminSeason): string[] {
  return Object.entries(getSeasonAbilities(season)).flatMap(([name, isAllowed]) => (isAllowed ? name : []));
}

function withStatus(season: AdminSeason, status: AdminSeason["status"], competitionStatus = status): AdminSeason {
  return {
    ...season,
    competitions: season.competitions.map((competition) => ({ ...competition, status: competitionStatus })),
    status,
  };
}

test("a draft can be filled in, deleted and, with a league, started", () => {
  assert.deepEqual(getAbilityNames(DRAFT), ["canCreateCup", "canDelete", "canEditCups", "canStart"]);
  assert.deepEqual(getAbilityNames({ ...DRAFT, competitions: [CUP] }), [
    "canCreateCup",
    "canCreateLeague",
    "canDelete",
    "canEditCups",
  ]);
});

test("the start can change until the first round starts, even after its date", () => {
  const abilityNames = ["canCancelStart", "canEditCups", "canStart"];

  assert.deepEqual(getAbilityNames(withStatus(DRAFT, "scheduled")), abilityNames);
  assert.deepEqual(getAbilityNames(withStatus(DRAFT, "in_progress", "scheduled")), abilityNames);
});

test("a season that started can only be followed by the next one, and only once", () => {
  for (const status of ["in_progress", "finished"] as const) {
    assert.deepEqual(getAbilityNames(withStatus(DRAFT, status)), ["canEditCups", "canRollOver"]);
    assert.deepEqual(getAbilityNames(withStatus({ ...DRAFT, nextSeasonId: "next-id" }, status)), []);
  }
});

test("the squad rule is locked when the cup starts", () => {
  assert.deepEqual(
    (["draft", "scheduled", "in_progress", "finished"] as const).map((status) => canChangeSquadRule({ ...CUP, status })),
    [true, true, false, false],
  );
});

test("the name of a season has two years in a row", () => {
  assert.equal(getSeasonNameError(" 2026/2027 "), undefined);

  for (const name of ["", "2026", "2026/2028", "2027/2026", "26/27", "2026-2027"]) {
    assert.match(getSeasonNameError(name) ?? "", /dois anos seguidos/);
  }
});

test("the first round is at 19:00 in Brasília on the chosen day, wherever the admin is", () => {
  const startsAt = parseStartDateInput("2027-01-10");

  assert.equal(startsAt?.toISOString(), "2027-01-10T22:00:00.000Z");
  assert.equal(toDateInput(new Date("2027-01-11T01:30:00.000Z")), "2027-01-10");
  assert.equal(parseStartDateInput(""), null);
});

test("shows the dates of a season in Brasília time", () => {
  assert.match(getSeasonDatesText(DRAFT), /Sem datas/);
  assert.equal(
    getSeasonDatesText({ ...DRAFT, endsAt: "2027-03-01T22:00:00.000Z", startsAt: "2027-01-10T22:00:00.000Z" }),
    "De 10 de janeiro de 2027, 19:00 (Brasília) até 01 de março de 2027, 19:00 (Brasília)",
  );
});

test("describes the rules of a cup", () => {
  assert.deepEqual(getCupRulesTexts(CUP_RULES), [
    "Campeão: 1 VIP de 24 h e 1.500 moedas",
    "Vice-campeão: 2 VIPs de 24 h",
    "Com escalação: só os gols de quem o clube escalar somam ao placar",
    "Não repete na próxima temporada",
  ]);
  assert.equal(getCupRulesTexts({ ...CUP_RULES, prizes: [] })[0], "Sem prêmios");
});

test("refuses the prizes that the server would refuse, or give to another placement", () => {
  const prize = { coins: "10", vipQuantity: "1" };

  assert.equal(getPrizesError([EMPTY_PRIZE, EMPTY_PRIZE, EMPTY_PRIZE]), undefined);
  assert.equal(getPrizesError([{ coins: "1000000", vipQuantity: "1000" }, prize, EMPTY_PRIZE]), undefined);
  assert.match(getPrizesError([{ coins: "1000001", vipQuantity: "" }]) ?? "", /Campeão: use até 1\.000\.000 moedas/);
  assert.match(getPrizesError([prize, { coins: "", vipQuantity: "1001" }]) ?? "", /Vice-campeão: use até 1\.000 VIPs/);

  for (const coins of ["-1", "1.5", "1,5", "1e3", "dez"]) {
    assert.match(getPrizesError([{ coins, vipQuantity: "" }]) ?? "", /números inteiros/);
  }

  assert.match(getPrizesError([prize, EMPTY_PRIZE, prize]) ?? "", /Falta o prêmio de Vice-campeão/);
  assert.match(getPrizesError([{ coins: "0", vipQuantity: "" }, prize]) ?? "", /Falta o prêmio de Campeão/);
});

test("offers only the standard cups that the season does not have", () => {
  assert.deepEqual(getCupKinds([LEAGUE]), ["Copa do Brasil", "Copa Brazuca", OTHER_CUP]);
  assert.deepEqual(getCupKinds([LEAGUE, CUP]), ["Copa Brazuca", OTHER_CUP]);
});

test("says what is wrong in a new cup", () => {
  assert.deepEqual(getNewCupFormErrors(OTHER_CUP_VALUES, [CUP]), {});
  assert.match(getNewCupFormErrors({ ...OTHER_CUP_VALUES, name: " " }, []).name ?? "", /Escreva o nome/);
  assert.match(getNewCupFormErrors({ ...OTHER_CUP_VALUES, name: "copa brazuca" }, []).name ?? "", /copa padrão/);
  assert.match(
    getNewCupFormErrors(OTHER_CUP_VALUES, [{ ...CUP, name: "COPA DE VERÃO" }]).name ?? "",
    /já tem uma copa/,
  );
  assert.match(
    getNewCupFormErrors({ ...OTHER_CUP_VALUES, clubIds: ["a"], isChoosingClubs: true }, []).clubIds ?? "",
    /de 2 a 128/,
  );
  // What is hidden in a standard cup is not checked.
  assert.deepEqual(getNewCupFormErrors({ ...OTHER_CUP_VALUES, kind: "Copa do Brasil", name: "" }, []), {});
});

test("sends the prizes and the squad rule only in a cup that is not a standard one", () => {
  assert.deepEqual(toNewCup(OTHER_CUP_VALUES), {
    name: "Copa de Verão",
    prizes: [{ coins: 1000, vipQuantity: 0 }],
    usesSquads: false,
  });
  assert.deepEqual(toNewCup({ ...OTHER_CUP_VALUES, kind: "Copa Brazuca" }), { name: "Copa Brazuca" });
});

test("the chosen clubs are drawn before they are sent", () => {
  const clubIds = ["a", "b", "c", "d"];

  assert.deepEqual(shuffle(clubIds, () => 0), ["b", "c", "d", "a"]);
  assert.deepEqual(clubIds, ["a", "b", "c", "d"]);
  assert.deepEqual(toNewCup({ ...OTHER_CUP_VALUES, clubIds, isChoosingClubs: true }).clubIds?.sort(), clubIds);
  assert.equal(toNewCup({ ...OTHER_CUP_VALUES, clubIds }).clubIds, undefined);
});

test("an edit sends only the rules that changed", () => {
  const values = toCupRulesFormValues(CUP_RULES);

  assert.deepEqual(values.prizes, [{ coins: "1500", vipQuantity: "1" }, { coins: "", vipQuantity: "2" }, EMPTY_PRIZE]);
  assert.deepEqual(getChangedCupRules(CUP_RULES, values), {});
  assert.deepEqual(getChangedCupRules(CUP_RULES, { ...values, repeatInNextSeason: true }), { repeatInNextSeason: true });
  assert.deepEqual(getChangedCupRules(CUP_RULES, { ...values, usesSquads: false }), { usesSquads: false });
  assert.deepEqual(getChangedCupRules(CUP_RULES, { ...values, prizes: [values.prizes[0], EMPTY_PRIZE, EMPTY_PRIZE] }), {
    prizes: [CUP_RULES.prizes[0]],
  });
});

test("warns about a third prize that a small cup never pays", () => {
  const prizes = Array.from({ length: 3 }, () => ({ coins: 1, vipQuantity: 0 }));

  assert.equal(hasUnpaidThirdPrize({ clubIds: ["a", "b", "c"], prizes }), true);
  assert.equal(hasUnpaidThirdPrize({ clubIds: ["a", "b", "c", "d"], prizes }), false);
  assert.equal(hasUnpaidThirdPrize({ clubIds: ["a", "b"], prizes: prizes.slice(0, 2) }), false);
});

test("names who plays each match of the bracket", () => {
  const phases = getCupPhases(
    [
      {
        matches: [{ awayClubId: "b", awayFromMatchIndex: null, homeClubId: "a", homeFromMatchIndex: null }],
        slug: "semifinal",
      },
      {
        matches: [{ awayClubId: "c", awayFromMatchIndex: null, homeClubId: null, homeFromMatchIndex: 0 }],
        slug: "final",
      },
    ],
    new Map([["a", "Bahia"], ["b", "Santos"]]),
  );

  assert.deepEqual(phases, [
    { label: "Semifinal", matchTexts: ["Bahia x Santos"] },
    { label: "Final", matchTexts: ["Vencedor do jogo 1 x Clube sem nome"] },
  ]);
});

test("summarizes the calendar by competition, and lists every round", () => {
  const rounds: SeasonRound[] = [
    { competition: LEAGUE, cupRound: null, date: "2027-01-10T22:00:00.000Z", leagueRound: 1 },
    { competition: CUP, cupRound: { slug: "round_of_32" }, date: "2027-01-11T22:00:00.000Z", leagueRound: null },
    { competition: LEAGUE, cupRound: null, date: "2027-01-12T22:00:00.000Z", leagueRound: 2 },
    { competition: CUP, cupRound: { slug: "final" }, date: "2027-01-13T22:00:00.000Z", leagueRound: null },
  ];

  assert.deepEqual(getCalendarSummary(rounds), [
    { id: "league-id", text: "Campeonato Brasileiro: 2 rodadas, de 10 de janeiro de 2027 a 12 de janeiro de 2027" },
    { id: "cup-id", text: "Copa do Brasil: 2 rodadas, de 11 de janeiro de 2027 a 13 de janeiro de 2027" },
  ]);
  assert.deepEqual(getCalendarTexts(rounds), [
    "10 de janeiro de 2027: Campeonato Brasileiro, rodada 1",
    "11 de janeiro de 2027: Copa do Brasil, 1ª fase",
    "12 de janeiro de 2027: Campeonato Brasileiro, rodada 2",
    "13 de janeiro de 2027: Copa do Brasil, Final",
  ]);
});
