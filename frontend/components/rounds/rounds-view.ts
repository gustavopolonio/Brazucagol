import type { MatchStatus, RoundClub, RoundMatch, RoundSchedule } from "@/components/rounds/rounds-data";
import type {
  ApiClub,
  ApiMatchStatus,
  Cup,
  CupMatch,
  CupParticipant,
  CupRound,
  CurrentRound,
  DivisionStandings,
  LeagueMatch,
  Season,
  Standing,
} from "@/lib/competitions-api";

import { toBrasiliaRoundStart } from "../../lib/brasiliaTime.ts";
import { getImageUrl } from "../../lib/image-url.ts";
import { competitionColors } from "./competition-colors.ts";
import { formatDateAndTime } from "./rounds-formatters.ts";

/** Clubs that go up, and that go down, between two divisions: `CLUBS_MOVED_PER_BOUNDARY` in the backend. */
export const CLUBS_MOVED_PER_DIVISION = 4;

/** The only cup where each club chooses its players. The API does not tell it from the other ones. */
export const SQUAD_CUP_NAME = "Copa Brazuca";

const ROUND_DURATION_MILLISECONDS = 24 * 60 * 60 * 1000;

const matchStatusByApiStatus: Record<ApiMatchStatus, MatchStatus> = {
  finished: "finished",
  in_progress: "live",
  pending: "scheduled",
};

const cupPhaseLabelBySlug: Record<string, string> = {
  final: "Final",
  quarterfinal: "Quartas de final",
  round_of_16: "Oitavas de final",
  semifinal: "Semifinal",
};

type CupBracket = { cup: Cup; rounds: CupRound[] };

type LeagueDivisionMatches = { divisionName: string; id: string; matches: LeagueMatch[]; name: string };

/** The phases before the round of 16 have a number, because the first one depends on the number of clubs. */
export function getCupPhaseLabels(rounds: Pick<CupRound, "slug">[]): Map<string, string> {
  return new Map(rounds.map(({ slug }, roundIndex) => [slug, cupPhaseLabelBySlug[slug] ?? `${roundIndex + 1}ª fase`]));
}

function toRoundClub({ id, logoUrl, name }: ApiClub): RoundClub {
  return { id, imageUrl: getImageUrl(logoUrl), name };
}

function toCupClub({ club, fromMatch }: CupParticipant, phaseLabels: Map<string, string>): RoundClub {
  if (club) {
    return toRoundClub(club);
  }

  if (!fromMatch) {
    return { name: "A definir" };
  }

  const { awayClub, homeClub, matchNumber, roundSlug, side } = fromMatch;

  return {
    name:
      homeClub && awayClub
        ? `Vencedor de ${homeClub.name} x ${awayClub.name}`
        : `Vencedor do jogo ${side}${matchNumber} (${phaseLabels.get(roundSlug) ?? "fase anterior"})`,
  };
}

function getRoundKey(date: string): string {
  return toBrasiliaRoundStart(new Date(date)).toISOString();
}

/** The calendar of the season, with the matches that have a date. League and cup rounds are never on the same day. */
export function toRoundSchedules({
  cupBrackets,
  currentRound,
  leagueDivision,
}: {
  cupBrackets: CupBracket[];
  currentRound: CurrentRound | null;
  leagueDivision: LeagueDivisionMatches | null;
}): RoundSchedule[] {
  const matchesByRoundKey = new Map<string, RoundMatch[]>();
  const currentRoundKey = currentRound?.status === "in_progress" ? getRoundKey(currentRound.startsAt) : null;

  function addMatch(
    { awayGoals, date, homeGoals, id, status }: CupMatch | LeagueMatch,
    details: Pick<RoundMatch, "awayClub" | "competition" | "homeClub" | "winnerClubId">,
  ) {
    if (date === null) {
      return;
    }

    const roundKey = getRoundKey(date);
    const roundMatches = matchesByRoundKey.get(roundKey) ?? [];
    roundMatches.push({
      ...details,
      awayScore: awayGoals,
      homeScore: homeGoals,
      id,
      kickoffAt: new Date(date),
      status: matchStatusByApiStatus[status],
    });
    matchesByRoundKey.set(roundKey, roundMatches);
  }

  if (leagueDivision) {
    const { divisionName, id, matches, name } = leagueDivision;

    for (const match of matches) {
      addMatch(match, {
        awayClub: toRoundClub(match.awayClub),
        competition: {
          ...competitionColors.league,
          id,
          name,
          stageLabel: `${divisionName} · Rodada ${match.leagueRound + 1}`,
        },
        homeClub: toRoundClub(match.homeClub),
      });
    }
  }

  for (const { cup, rounds } of cupBrackets) {
    const phaseLabels = getCupPhaseLabels(rounds);

    for (const { matches, slug } of rounds) {
      for (const match of matches) {
        addMatch(match, {
          awayClub: toCupClub(match.away, phaseLabels),
          competition: {
            ...(cup.name === SQUAD_CUP_NAME ? competitionColors.copaBrazuca : competitionColors.copaDoBrasil),
            id: cup.id,
            name: cup.name,
            stageLabel: match.isThirdPlace ? "Disputa de 3º lugar" : phaseLabels.get(slug)!,
          },
          homeClub: toCupClub(match.home, phaseLabels),
          winnerClubId: match.winnerClub?.id,
        });
      }
    }
  }

  return [...matchesByRoundKey.entries()]
    .sort(([firstRoundKey], [secondRoundKey]) => firstRoundKey.localeCompare(secondRoundKey))
    .map(([roundKey, matches], roundIndex) => {
      const roundStart = matches[0].kickoffAt;
      // Reversed, so that the first match of each competition names it: in the last round of a cup, that is the final.
      const competitions = new Map([...matches].reverse().map(({ competition }) => [competition.id, competition]));

      return {
        activeCompetitions: [...competitions.values()],
        globalRoundNumber: roundIndex + 1,
        isCurrentRound: roundKey === currentRoundKey,
        matches,
        roundEnd: new Date(roundStart.getTime() + ROUND_DURATION_MILLISECONDS),
        roundKey,
        roundStart,
      };
    });
}

/** The round in progress or, when there is none, the next one. `undefined` when every round is finished. */
export function findCurrentRound(rounds: RoundSchedule[]): RoundSchedule | undefined {
  return (
    rounds.find((round) => round.isCurrentRound) ??
    rounds.find((round) => round.matches.some((match) => match.status !== "finished"))
  );
}

/** What is happening in the season now. The API has no list of pauses: a pause is a season without a round today. */
export function getSeasonNotice(season: Season, currentRound: CurrentRound | null, now: Date): string {
  const hasSeasonStarted = season.startsAt !== null && Date.parse(season.startsAt) <= now.getTime();

  if (currentRound?.season.id === season.id) {
    const roundStart = new Date(currentRound.startsAt);

    if (currentRound.status === "in_progress") {
      return `Rodada ${currentRound.number} da temporada em andamento. Termina em ${formatDateAndTime(new Date(currentRound.endsAt))}.`;
    }

    if (roundStart.getTime() <= now.getTime()) {
      return `A rodada ${currentRound.number} da temporada vai começar em instantes.`;
    }

    return hasSeasonStarted
      ? `Temporada em pausa. A rodada ${currentRound.number} começa em ${formatDateAndTime(roundStart)}.`
      : `A temporada ainda não começou. A primeira rodada é em ${formatDateAndTime(roundStart)}.`;
  }

  if (season.endsAt !== null && Date.parse(season.endsAt) <= now.getTime()) {
    return `Temporada encerrada em ${formatDateAndTime(new Date(season.endsAt))}.`;
  }

  if (season.startsAt !== null && !hasSeasonStarted) {
    return `A temporada ainda não começou. Ela começa em ${formatDateAndTime(new Date(season.startsAt))}.`;
  }

  return "Esta temporada ainda não tem rodadas marcadas.";
}

export type StandingRow = Standing & {
  clubImageUrl?: string;
  goalDifference: number;
  /** Where the club would go if the season ended now. */
  zone: "promotion" | "relegation" | null;
};

export type StandingsDivision = { name: string; number: number; rows: StandingRow[] };

export function toStandingsDivisions(divisions: DivisionStandings[]): StandingsDivision[] {
  const lastDivisionNumber = Math.max(...divisions.map((division) => division.number));

  return divisions.map(({ name, number, standings }) => {
    const lastPosition = Math.max(...standings.map((standing) => standing.position));

    return {
      name,
      number,
      rows: standings.map((standing) => {
        const isPromoted = number > 1 && standing.position <= CLUBS_MOVED_PER_DIVISION;
        const isRelegated =
          number < lastDivisionNumber && standing.position > lastPosition - CLUBS_MOVED_PER_DIVISION;

        return {
          ...standing,
          clubImageUrl: getImageUrl(standing.clubLogoUrl),
          goalDifference: standing.goalsFor - standing.goalsAgainst,
          zone: isPromoted ? "promotion" : isRelegated ? "relegation" : null,
        };
      }),
    };
  });
}

export type CupMatchCard = {
  away: RoundClub & { isWinner: boolean };
  awayScore: number;
  date: Date | null;
  home: RoundClub & { isWinner: boolean };
  homeScore: number;
  id: string;
  /** A cup match that ends in a draw is decided by a coin flip. */
  isDecidedByCoinFlip: boolean;
  label: string;
  status: MatchStatus;
};

export type CupPhase = {
  isFinished: boolean;
  label: string;
  matchCards: CupMatchCard[];
  slug: string;
};

function getCupMatchLabel(match: CupMatch, isFinal: boolean): string {
  if (match.isThirdPlace) {
    return "Disputa de 3º lugar";
  }

  return isFinal ? "Final" : `Jogo ${match.side}${match.matchNumber}`;
}

export function toCupPhases(rounds: CupRound[]): CupPhase[] {
  const phaseLabels = getCupPhaseLabels(rounds);

  return rounds.map(({ matches, slug, totalClubs }) => ({
    isFinished: matches.every((match) => match.status === "finished"),
    label: phaseLabels.get(slug)!,
    matchCards: matches.map((match) => {
      const { away, home, winnerClub } = match;

      return {
        away: { ...toCupClub(away, phaseLabels), isWinner: winnerClub !== null && winnerClub.id === away.club?.id },
        awayScore: match.awayGoals,
        date: match.date === null ? null : new Date(match.date),
        home: { ...toCupClub(home, phaseLabels), isWinner: winnerClub !== null && winnerClub.id === home.club?.id },
        homeScore: match.homeGoals,
        id: match.id,
        isDecidedByCoinFlip: winnerClub !== null && match.homeGoals === match.awayGoals,
        label: getCupMatchLabel(match, totalClubs === 2),
        status: matchStatusByApiStatus[match.status],
      };
    }),
    slug,
  }));
}
