import assert from "node:assert/strict";
import { test } from "node:test";

import type { CupMatch, CupRound, CurrentRound, LeagueMatch, Season, Standing } from "@/lib/competitions-api";

import { competitionColors } from "./competition-colors.ts";
import {
  findCurrentRound,
  getSeasonNotice,
  toCupPhases,
  toRoundSchedules,
  toStandingsDivisions,
} from "./rounds-view.ts";

const HOME_CLUB = { id: "home-id", logoUrl: "https://crests.test/home.png", name: "Aurora Paulista" };
const AWAY_CLUB = { id: "away-id", logoUrl: "javascript:alert(1)", name: "Serra Azul" };
const NOTHING_KNOWN = { club: null, fromMatch: null };

const LEAGUE_MATCH: LeagueMatch = {
  awayClub: AWAY_CLUB,
  awayGoals: 2,
  date: "2026-12-12T22:00:00.000Z",
  homeClub: HOME_CLUB,
  homeGoals: 3,
  id: "league-match-id",
  leagueRound: 0,
  status: "finished",
};

const CUP_MATCH: CupMatch = {
  away: { club: AWAY_CLUB, fromMatch: null },
  awayGoals: 0,
  date: "2026-12-14T22:00:00.000Z",
  home: { club: HOME_CLUB, fromMatch: null },
  homeGoals: 0,
  id: "cup-match-id",
  isThirdPlace: false,
  matchNumber: 1,
  side: "A",
  status: "pending",
  winnerClub: null,
};

const CURRENT_ROUND: CurrentRound = {
  endsAt: "2026-12-14T22:00:00.000Z",
  number: 2,
  season: { id: "season-id", name: "2026/2027" },
  startsAt: "2026-12-13T22:00:00.000Z",
  status: "in_progress",
};

const SEASON: Season = {
  endsAt: "2027-02-03T22:00:00.000Z",
  id: "season-id",
  name: "2026/2027",
  startsAt: "2026-12-12T22:00:00.000Z",
};

function createCupRound(slug: string, totalClubs: number, matches: Partial<CupMatch>[]): CupRound {
  return {
    matches: matches.map((match, matchIndex) => ({ ...CUP_MATCH, id: `${slug}-${matchIndex}`, ...match })),
    slug,
    totalClubs,
  };
}

test("puts the matches of the league and of the cups in one calendar, by date", () => {
  const rounds = toRoundSchedules({
    cupBrackets: [
      {
        cup: { id: "cup-id", name: "Copa Brazuca", usesSquads: true },
        rounds: [createCupRound("round_of_128", 128, [{}])],
      },
    ],
    currentRound: CURRENT_ROUND,
    leagueDivision: {
      divisionName: "Série B",
      id: "league-id",
      matches: [
        { ...LEAGUE_MATCH, date: CURRENT_ROUND.startsAt, id: "second-match-id", leagueRound: 1, status: "in_progress" },
        LEAGUE_MATCH,
        { ...LEAGUE_MATCH, date: null, id: "match-without-date-id", leagueRound: 2 },
      ],
      name: "Liga Brazucagol",
    },
  });

  assert.deepEqual(
    rounds.map((round) => ({
      competitions: round.activeCompetitions.map(({ name, stageLabel }) => `${name} ${stageLabel}`),
      isCurrentRound: round.isCurrentRound,
      matches: round.matches.map(({ id, status }) => `${id} ${status}`),
      number: round.globalRoundNumber,
      roundEnd: round.roundEnd.toISOString(),
      roundKey: round.roundKey,
    })),
    [
      {
        competitions: ["Liga Brazucagol Série B · Rodada 1"],
        isCurrentRound: false,
        matches: ["league-match-id finished"],
        number: 1,
        roundEnd: "2026-12-13T22:00:00.000Z",
        roundKey: "2026-12-12T22:00:00.000Z",
      },
      {
        competitions: ["Liga Brazucagol Série B · Rodada 2"],
        isCurrentRound: true,
        matches: ["second-match-id live"],
        number: 2,
        roundEnd: "2026-12-14T22:00:00.000Z",
        roundKey: "2026-12-13T22:00:00.000Z",
      },
      {
        competitions: ["Copa Brazuca 1ª fase"],
        isCurrentRound: false,
        matches: ["round_of_128-0 scheduled"],
        number: 3,
        roundEnd: "2026-12-15T22:00:00.000Z",
        roundKey: "2026-12-14T22:00:00.000Z",
      },
    ],
  );
  assert.deepEqual(rounds[0].matches[0].homeClub, {
    id: "home-id",
    imageUrl: "https://crests.test/home.png",
    name: "Aurora Paulista",
  });
  assert.deepEqual(rounds[0].matches[0].awayClub, { id: "away-id", imageUrl: undefined, name: "Serra Azul" });
});

test("a season without dates, or without competitions, has no rounds", () => {
  assert.deepEqual(toRoundSchedules({ cupBrackets: [], currentRound: null, leagueDivision: null }), []);
  assert.deepEqual(
    toRoundSchedules({
      cupBrackets: [
        {
          cup: { id: "cup-id", name: "Copa do Brasil", usesSquads: false },
          rounds: [createCupRound("final", 2, [{ date: null }])],
        },
      ],
      currentRound: null,
      leagueDivision: null,
    }),
    [],
  );
});

test("the cups with squads have their own colors, whatever their names", () => {
  const [round] = toRoundSchedules({
    cupBrackets: [true, false].map((usesSquads) => ({
      cup: { id: String(usesSquads), name: "Copa Verão", usesSquads },
      rounds: [createCupRound("final", 2, [{}])],
    })),
    currentRound: null,
    leagueDivision: null,
  });

  assert.deepEqual(
    round.matches.map(({ competition }) => competition.accentStart),
    [competitionColors.copaBrazuca.accentStart, competitionColors.copaDoBrasil.accentStart],
  );
});

test("the last round of a cup is named after the final", () => {
  const [round] = toRoundSchedules({
    cupBrackets: [
      {
        cup: { id: "cup-id", name: "Copa do Brasil", usesSquads: false },
        rounds: [createCupRound("final", 2, [{}, { isThirdPlace: true, side: "B" }])],
      },
    ],
    currentRound: null,
    leagueDivision: null,
  });

  assert.deepEqual(round.activeCompetitions.map(({ stageLabel }) => stageLabel), ["Final"]);
  assert.deepEqual(round.matches.map(({ competition }) => competition.stageLabel), ["Final", "Disputa de 3º lugar"]);
});

test("finds the round in progress, the next one, or none when the season is over", () => {
  const createRounds = (statuses: LeagueMatch["status"][], currentRound: CurrentRound | null) =>
    toRoundSchedules({
      cupBrackets: [],
      currentRound,
      leagueDivision: {
        divisionName: "Série A",
        id: "league-id",
        matches: statuses.map((status, roundIndex) => ({
          ...LEAGUE_MATCH,
          date: `2026-12-${12 + roundIndex}T22:00:00.000Z`,
          id: `match-${roundIndex}`,
          leagueRound: roundIndex,
          status,
        })),
        name: "Liga Brazucagol",
      },
    });

  const roundsInProgress = createRounds(["finished", "in_progress", "pending"], CURRENT_ROUND);
  const roundsInPause = createRounds(["finished", "finished", "pending"], { ...CURRENT_ROUND, status: "pending" });

  assert.equal(findCurrentRound(roundsInProgress), roundsInProgress[1]);
  assert.equal(findCurrentRound(roundsInPause), roundsInPause[2]);
  assert.equal(roundsInPause.some((round) => round.isCurrentRound), false);
  assert.equal(findCurrentRound(createRounds(["finished", "finished"], null)), undefined);
});

test("says what is happening in the season, in Brasília time", () => {
  const pendingRound: CurrentRound = { ...CURRENT_ROUND, status: "pending" };
  const duringSeason = new Date("2026-12-13T20:00:00.000Z");
  const beforeSeason = new Date("2026-12-01T20:00:00.000Z");
  const afterSeason = new Date("2027-02-10T20:00:00.000Z");
  const unscheduledSeason: Season = { ...SEASON, endsAt: null, startsAt: null };

  assert.equal(
    getSeasonNotice(SEASON, CURRENT_ROUND, duringSeason),
    "Rodada 2 da temporada em andamento. Termina em 14/12 às 19:00 (Brasília).",
  );
  assert.equal(
    getSeasonNotice(SEASON, pendingRound, duringSeason),
    "Temporada em pausa. A rodada 2 começa em 13/12 às 19:00 (Brasília).",
  );
  assert.equal(
    getSeasonNotice(SEASON, pendingRound, new Date(CURRENT_ROUND.startsAt)),
    "A rodada 2 da temporada vai começar em instantes.",
  );
  assert.equal(
    getSeasonNotice(SEASON, pendingRound, beforeSeason),
    "A temporada ainda não começou. A primeira rodada é em 13/12 às 19:00 (Brasília).",
  );
  assert.equal(
    getSeasonNotice(SEASON, { ...CURRENT_ROUND, season: { id: "other-season-id", name: "2027/2028" } }, afterSeason),
    "Temporada encerrada em 03/02 às 19:00 (Brasília).",
  );
  assert.equal(
    getSeasonNotice(SEASON, null, beforeSeason),
    "A temporada ainda não começou. Ela começa em 12/12 às 19:00 (Brasília).",
  );
  assert.equal(getSeasonNotice(SEASON, null, duringSeason), "Esta temporada ainda não tem rodadas marcadas.");
  assert.equal(getSeasonNotice(unscheduledSeason, null, duringSeason), "Esta temporada ainda não tem rodadas marcadas.");
});

test("marks who would go up and down, except above the first division and below the last one", () => {
  const standings = Array.from({ length: 20 }, (_, index): Standing => ({
    clubId: `club-${index + 1}`,
    clubLogoUrl: index === 0 ? "https://crests.test/club.png" : null,
    clubName: `Clube ${index + 1}`,
    defeats: 1,
    draws: 2,
    goalsAgainst: 15,
    goalsFor: 11,
    matchesPlayed: 6,
    points: 11,
    position: index + 1,
    wins: 3,
  }));
  const divisions = toStandingsDivisions([1, 2, 3].map((number) => ({ name: `Série ${number}`, number, standings })));
  const getPositions = (divisionIndex: number, zone: "promotion" | "relegation") =>
    divisions[divisionIndex].rows.filter((row) => row.zone === zone).map((row) => row.position);

  assert.deepEqual(getPositions(0, "promotion"), []);
  assert.deepEqual(getPositions(0, "relegation"), [17, 18, 19, 20]);
  assert.deepEqual(getPositions(1, "promotion"), [1, 2, 3, 4]);
  assert.deepEqual(getPositions(1, "relegation"), [17, 18, 19, 20]);
  assert.deepEqual(getPositions(2, "promotion"), [1, 2, 3, 4]);
  assert.deepEqual(getPositions(2, "relegation"), []);
  assert.equal(divisions[0].rows[0].goalDifference, -4);
  assert.equal(divisions[0].rows[0].clubImageUrl, "https://crests.test/club.png");
  assert.equal(divisions[0].rows[1].clubImageUrl, undefined);
  assert.deepEqual(toStandingsDivisions([]), []);
});

test("names the phases and the matches of a cup, and the clubs that are not known yet", () => {
  const phases = toCupPhases([
    createCupRound("round_of_128", 128, [{ status: "finished" }]),
    createCupRound("round_of_16", 16, [{ matchNumber: 3, side: "B", status: "in_progress" }]),
    createCupRound("final", 2, [
      {
        away: {
          club: null,
          fromMatch: { awayClub: null, homeClub: HOME_CLUB, matchNumber: 3, roundSlug: "round_of_16", side: "B" },
        },
        date: null,
        home: {
          club: null,
          fromMatch: { awayClub: AWAY_CLUB, homeClub: HOME_CLUB, matchNumber: 1, roundSlug: "round_of_16", side: "A" },
        },
      },
      { away: NOTHING_KNOWN, home: NOTHING_KNOWN, isThirdPlace: true, side: "B" },
    ]),
  ]);

  assert.deepEqual(phases.map(({ isFinished, label }) => ({ isFinished, label })), [
    { isFinished: true, label: "1ª fase" },
    { isFinished: false, label: "Oitavas de final" },
    { isFinished: false, label: "Final" },
  ]);
  assert.deepEqual(phases.flatMap((phase) => phase.matchCards.map(({ label, status }) => `${label} ${status}`)), [
    "Jogo A1 finished",
    "Jogo B3 live",
    "Final scheduled",
    "Disputa de 3º lugar scheduled",
  ]);

  const [final, thirdPlaceMatch] = phases[2].matchCards;
  assert.equal(final.date, null);
  assert.equal(final.home.name, "Vencedor de Aurora Paulista x Serra Azul");
  assert.equal(final.away.name, "Vencedor do jogo B3 (Oitavas de final)");
  assert.equal(thirdPlaceMatch.home.name, "A definir");
});

test("the calendar has the winner of the cup matches that are finished", () => {
  const rounds = toRoundSchedules({
    cupBrackets: [
      {
        cup: { id: "cup-id", name: "Copa do Brasil", usesSquads: false },
        rounds: [createCupRound("semifinal", 4, [{ status: "finished", winnerClub: AWAY_CLUB }, {}])],
      },
    ],
    currentRound: null,
    leagueDivision: null,
  });

  assert.deepEqual(rounds[0].matches.map(({ winnerClubId }) => winnerClubId), ["away-id", undefined]);
});

test("tells the winner of a cup match, and when a coin flip decided it", () => {
  const [{ matchCards }] = toCupPhases([
    createCupRound("semifinal", 4, [
      { awayGoals: 1, homeGoals: 4, status: "finished", winnerClub: HOME_CLUB },
      { awayGoals: 2, homeGoals: 2, status: "finished", winnerClub: AWAY_CLUB },
      { awayGoals: 2, homeGoals: 2, status: "in_progress", winnerClub: null },
    ]),
  ]);

  assert.deepEqual(
    matchCards.map(({ away, home, isDecidedByCoinFlip }) => [home.isWinner, away.isWinner, isDecidedByCoinFlip]),
    [
      [true, false, false],
      [false, true, true],
      [false, false, false],
    ],
  );
});
