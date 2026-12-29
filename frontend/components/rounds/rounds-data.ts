import {
  addBrasiliaDays,
  brasiliaTimeLabel,
  createBrasiliaDate,
  formatBrasiliaTime,
  getBrasiliaDateParts,
  toBrasiliaRoundStart,
} from "@/lib/brasiliaTime";
import { competitionColors, type CompetitionColors } from "@/components/rounds/competition-colors";

export type ClubDefinition = {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  imageUrl?: string;
};

/** The clubs of the API have no short name. A club that is not known yet has no `id`. */
export type RoundClub = Pick<ClubDefinition, "imageUrl" | "name"> & {
  id?: string;
  shortName?: string;
};

export type CompetitionSchedule = CompetitionColors & {
  id: string;
  name: string;
  /** Only in the mock data. */
  description?: string;
  stageLabel: string;
};

export type MatchStatus = "scheduled" | "live" | "finished";

export type RoundMatch = {
  id: string;
  competition: CompetitionSchedule;
  kickoffAt: Date;
  homeClub: RoundClub;
  awayClub: RoundClub;
  homeScore: number;
  awayScore: number;
  status: MatchStatus;
  /** Only in the cup matches that are finished. */
  winnerClubId?: string;
  /** Only in the mock data. */
  minuteLabel?: string;
};

export type RoundSchedule = {
  roundKey: string;
  globalRoundNumber: number;
  roundStart: Date;
  roundEnd: Date;
  activeCompetitions: CompetitionSchedule[];
  matches: RoundMatch[];
  isCurrentRound: boolean;
};

type CompetitionId = "liga-brazucagol" | "copa-brazuca" | "copa-do-brasil";

type CompetitionDefinition = CompetitionColors & {
  id: CompetitionId;
  name: string;
  description: string;
  clubs: ClubDefinition[];
  featuredMatchCount: number;
  getStageLabel: (appearanceNumber: number) => string;
};

const clubBadgeImageUrls = {
  cruzeiro: "https://escudosfc.com.br/images/cruzeiro.png",
  atletico: "https://escudosfc.com.br/images/atletico.png",
  bahia: "https://escudosfc.com.br/images/bahia.png",
  botafogo: "https://escudosfc.com.br/images/botafogo.gif",
  fluminense: "https://escudosfc.com.br/images/fluminense.png",
  palmeiras: "https://escudosfc.com.br/images/palmeiras.png",
  internacional: "https://escudosfc.com.br/images/interrs.png",
  santos: "https://escudosfc.com.br/images/santos.png",
  saoPaulo: "https://escudosfc.com.br/images/saopaulo.png",
} as const;

const leagueClubs: ClubDefinition[] = [
  createClub("Palmeiras", "PAL", "#14532d", "#dcfce7", clubBadgeImageUrls.palmeiras),
  createClub("Flamengo", "FLA", "#991b1b", "#fee2e2"),
  createClub("Corinthians", "COR", "#111827", "#f3f4f6"),
  createClub("Sao Paulo", "SAO", "#7f1d1d", "#fee2e2", clubBadgeImageUrls.saoPaulo),
  createClub("Santos", "SAN", "#1f2937", "#f3f4f6", clubBadgeImageUrls.santos),
  createClub("Internacional", "INT", "#b91c1c", "#fee2e2", clubBadgeImageUrls.internacional),
  createClub("Gremio", "GRE", "#1d4ed8", "#dbeafe"),
  createClub("Bahia", "BAH", "#1d4ed8", "#fee2e2", clubBadgeImageUrls.bahia),
  createClub("Cruzeiro", "CRU", "#1e3a8a", "#dbeafe", clubBadgeImageUrls.cruzeiro),
  createClub("Botafogo", "BOT", "#111827", "#f9fafb", clubBadgeImageUrls.botafogo),
  createClub("Fluminense", "FLU", "#7c2d12", "#dcfce7", clubBadgeImageUrls.fluminense),
  createClub("Vasco", "VAS", "#7f1d1d", "#f8fafc"),
  createClub("Fortaleza", "FOR", "#1d4ed8", "#fee2e2"),
  createClub("Sport", "SPT", "#991b1b", "#fef3c7"),
  createClub("Goias", "GOI", "#166534", "#dcfce7"),
  createClub("Coritiba", "CFC", "#14532d", "#ecfccb"),
  createClub("Ceara", "CEA", "#111827", "#e5e7eb"),
  createClub("Athletico", "CAP", "#991b1b", "#fecaca"),
  createClub("Atletico MG", "CAM", "#1f2937", "#e5e7eb", clubBadgeImageUrls.atletico),
  createClub("Juventude", "JUV", "#166534", "#ecfccb"),
];

export const cupClubs: ClubDefinition[] = [
  ...leagueClubs,
  createClub("Remo", "REM", "#1e3a8a", "#dbeafe"),
  createClub("Vila Nova", "VIL", "#dc2626", "#fee2e2"),
  createClub("Portuguesa", "LUS", "#dc2626", "#fef3c7"),
  createClub("Campinense", "CPN", "#ef4444", "#fff1f2"),
  createClub("Goiania", "GOE", "#374151", "#f3f4f6"),
  createClub("Ponte Preta", "PON", "#111827", "#f3f4f6"),
  createClub("Criciuma", "CRI", "#f59e0b", "#111827"),
  createClub("Cuiaba", "CUI", "#eab308", "#14532d"),
  createClub("Operario", "OPE", "#1f2937", "#f3f4f6"),
  createClub("America RN", "AME", "#dc2626", "#fef2f2"),
  createClub("Nautico", "NAU", "#dc2626", "#ffffff"),
  createClub("Paysandu", "PAY", "#1e3a8a", "#e0f2fe"),
  createClub("CSA", "CSA", "#2563eb", "#eff6ff"),
  createClub("Figueirense", "FIG", "#111827", "#e5e7eb"),
  createClub("Sampaio", "SAM", "#166534", "#fef3c7"),
  createClub("ABC", "ABC", "#111827", "#f3f4f6"),
];

// 80 clubs: 48 of them enter in the 2nd stage. The third-place match is played along with the final.
const cupStages = [
  "1ª fase",
  "2ª fase",
  "3ª fase",
  "oitavas",
  "quartas",
  "semi",
  "final e 3º lugar",
] as const;

const competitionDefinitions: CompetitionDefinition[] = [
  {
    id: "liga-brazucagol",
    name: "Liga Brazucagol",
    description: "4 divisões · 20 clubes cada · 38 rodadas",
    ...competitionColors.league,
    clubs: leagueClubs,
    featuredMatchCount: 5,
    getStageLabel: (appearanceNumber) => `Rodada ${((appearanceNumber - 1) % 38) + 1}`,
  },
  {
    id: "copa-brazuca",
    name: "Copa Brazuca",
    description: "80 clubes · até 11 jogadores por clube",
    ...competitionColors.copaBrazuca,
    clubs: cupClubs,
    featuredMatchCount: 2,
    getStageLabel: (appearanceNumber) =>
      capitalizeLabel(cupStages[(appearanceNumber - 1) % cupStages.length]),
  },
  {
    id: "copa-do-brasil",
    name: "Copa do Brasil",
    description: "80 clubes · todos os jogadores",
    ...competitionColors.copaDoBrasil,
    clubs: cupClubs,
    featuredMatchCount: 3,
    getStageLabel: (appearanceNumber) =>
      capitalizeLabel(cupStages[(appearanceNumber - 1) % cupStages.length]),
  },
];

export function getCurrentRoundStart(referenceDate: Date) {
  const roundStart = toBrasiliaRoundStart(referenceDate);

  if (referenceDate.getTime() < roundStart.getTime()) {
    return addBrasiliaDays(roundStart, -1);
  }

  return roundStart;
}

export function buildRoundsTimeline(
  currentRoundStart: Date,
  referenceDate: Date,
  pastRoundCount = 180,
  futureRoundCount = 240
) {
  const rounds: RoundSchedule[] = [];

  for (let roundOffset = -pastRoundCount; roundOffset <= futureRoundCount; roundOffset += 1) {
    const roundStart = addBrasiliaDays(currentRoundStart, roundOffset);
    const roundEnd = addBrasiliaDays(roundStart, 1);
    const globalRoundNumber = pastRoundCount + roundOffset + 1;
    const activeCompetitions = getCompetitionIdsForRound(globalRoundNumber)
      .map((competitionId) =>
        competitionDefinitions.find((competitionDefinition) => competitionDefinition.id === competitionId)
      )
      .filter((competitionDefinition): competitionDefinition is CompetitionDefinition => Boolean(competitionDefinition))
      .map((competitionDefinition) => ({
        id: competitionDefinition.id,
        name: competitionDefinition.name,
        description: competitionDefinition.description,
        stageLabel: competitionDefinition.getStageLabel(
          getCompetitionAppearanceNumber(globalRoundNumber, competitionDefinition.id)
        ),
        accentStart: competitionDefinition.accentStart,
        accentEnd: competitionDefinition.accentEnd,
        textColor: competitionDefinition.textColor,
      }));

    const matches = createRoundMatches({
      activeCompetitions,
      globalRoundNumber,
      referenceDate,
      roundStart,
      roundEnd,
    });

    rounds.push({
      roundKey: roundStart.toISOString(),
      globalRoundNumber,
      roundStart,
      roundEnd,
      activeCompetitions,
      matches,
      isCurrentRound:
        referenceDate.getTime() >= roundStart.getTime() && referenceDate.getTime() < roundEnd.getTime(),
    });
  }

  return rounds;
}

function createRoundMatches({
  activeCompetitions,
  globalRoundNumber,
  referenceDate,
  roundStart,
  roundEnd,
}: {
  activeCompetitions: CompetitionSchedule[];
  globalRoundNumber: number;
  referenceDate: Date;
  roundStart: Date;
  roundEnd: Date;
}) {
  const roundMatches: RoundMatch[] = [];

  for (const competition of activeCompetitions) {
    const competitionDefinition = competitionDefinitions.find(
      (competitionDefinitionItem) => competitionDefinitionItem.id === competition.id
    );

    if (!competitionDefinition) {
      continue;
    }

    const usedClubIndexes = new Set<number>();

    for (
      let featuredMatchNumber = 0;
      featuredMatchNumber < competitionDefinition.featuredMatchCount;
      featuredMatchNumber += 1
    ) {
      const homeClubIndex = getUniqueClubIndex({
        clubs: competitionDefinition.clubs,
        preferredIndex:
          globalRoundNumber * (featuredMatchNumber + 2) +
          featuredMatchNumber * 5 +
          competitionDefinition.id.length,
        usedClubIndexes,
      });
      const awayClubIndex = getUniqueClubIndex({
        clubs: competitionDefinition.clubs,
        preferredIndex:
          globalRoundNumber * (featuredMatchNumber + 5) +
          featuredMatchNumber * 7 +
          competitionDefinition.name.length,
        usedClubIndexes,
      });
      const kickoffAt = roundStart;
      const matchStatus = getMatchStatus(referenceDate, roundStart, roundEnd);
      const homeScore =
        matchStatus === "scheduled"
          ? 0
          : (globalRoundNumber + featuredMatchNumber * 3 + competitionDefinition.id.length) % 6 + 99897;
      const awayScore =
        matchStatus === "scheduled"
          ? 0
          : (globalRoundNumber * 2 + featuredMatchNumber * 4 + competitionDefinition.name.length) % 5 + 2390;

      roundMatches.push({
        id: `${competition.id}-${globalRoundNumber}-${featuredMatchNumber}`,
        competition,
        kickoffAt,
        homeClub: competitionDefinition.clubs[homeClubIndex],
        awayClub: competitionDefinition.clubs[awayClubIndex],
        homeScore,
        awayScore,
        status: matchStatus,
        minuteLabel: getMinuteLabel(referenceDate, roundStart, roundEnd, matchStatus),
      });
    }
  }

  return roundMatches;
}

function getUniqueClubIndex({
  clubs,
  preferredIndex,
  usedClubIndexes,
}: {
  clubs: ClubDefinition[];
  preferredIndex: number;
  usedClubIndexes: Set<number>;
}) {
  let clubIndex = preferredIndex % clubs.length;

  while (usedClubIndexes.has(clubIndex)) {
    clubIndex = (clubIndex + 1) % clubs.length;
  }

  usedClubIndexes.add(clubIndex);

  return clubIndex;
}

function getMatchStatus(referenceDate: Date, roundStart: Date, roundEnd: Date): MatchStatus {
  const kickoffTimestamp = roundStart.getTime();
  const finishTimestamp = roundEnd.getTime();
  const referenceTimestamp = referenceDate.getTime();

  if (referenceTimestamp < kickoffTimestamp) {
    return "scheduled";
  }

  if (referenceTimestamp <= finishTimestamp) {
    return "live";
  }

  return "finished";
}

function getMinuteLabel(referenceDate: Date, roundStart: Date, roundEnd: Date, matchStatus: MatchStatus) {
  if (matchStatus === "scheduled") {
    return `Abre ${formatRoundWindow(roundStart, roundEnd)}`;
  }

  if (matchStatus === "finished") {
    return `Encerrada ${formatRoundWindow(roundStart, roundEnd)}`;
  }

  const elapsedHours = Math.floor((referenceDate.getTime() - roundStart.getTime()) / (1000 * 60 * 60));

  return `Janela em andamento · ${Math.max(0, elapsedHours)}h / 24h`;
}

function formatRoundWindow(roundStart: Date, roundEnd: Date) {
  return `${formatBrasiliaTime(roundStart)} -> ${formatBrasiliaTime(roundEnd)} ${brasiliaTimeLabel}`;
}

function capitalizeLabel(label: string) {
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function getCompetitionIdsForRound(roundNumber: number): CompetitionId[] {
  const rotationByRound = [
    "liga-brazucagol",
    "liga-brazucagol",
    "copa-do-brasil",
    "liga-brazucagol",
    "liga-brazucagol",
    "copa-brazuca",
    "liga-brazucagol",
    "liga-brazucagol",
  ] as const;

  return [rotationByRound[(roundNumber - 1) % rotationByRound.length]];
}

function getCompetitionAppearanceNumber(roundNumber: number, competitionId: CompetitionId) {
  let appearanceCount = 0;

  for (let currentRoundNumber = 1; currentRoundNumber <= roundNumber; currentRoundNumber += 1) {
    if (getCompetitionIdsForRound(currentRoundNumber).includes(competitionId)) {
      appearanceCount += 1;
    }
  }

  return appearanceCount;
}

/** The id of a mock club, for the screens that only have its short name. */
export function getMockClubId(shortName: string): string {
  return shortName.toLowerCase();
}

function createClub(
  name: string,
  shortName: string,
  primaryColor: string,
  secondaryColor: string,
  imageUrl?: string
): ClubDefinition {
  return {
    id: getMockClubId(shortName),
    name,
    shortName,
    primaryColor,
    secondaryColor,
    imageUrl,
  };
}

export function startOfMonth(referenceDate: Date) {
  return addMonths(referenceDate, 0);
}

export function addMonths(referenceDate: Date, monthCount: number) {
  const { year, month } = getBrasiliaDateParts(referenceDate);

  // Noon always exists, while midnight is skipped on days when daylight saving time starts
  return createBrasiliaDate({ year, month: month + monthCount, day: 1, hour: 12 });
}

export function buildMonthGrid(referenceMonth: Date) {
  const monthStart = startOfMonth(referenceMonth);
  const { year, month } = getBrasiliaDateParts(monthStart);
  const firstWeekdayIndex = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const firstGridDate = addBrasiliaDays(monthStart, -firstWeekdayIndex);
  const calendarDays: Date[] = [];

  for (let dayOffset = 0; dayOffset < 42; dayOffset += 1) {
    calendarDays.push(addBrasiliaDays(firstGridDate, dayOffset));
  }

  return calendarDays;
}

export function getRoundKeyFromDate(referenceDate: Date) {
  return toBrasiliaRoundStart(referenceDate).toISOString();
}

export function isSameMonth(firstDate: Date, secondDate: Date) {
  const firstDateParts = getBrasiliaDateParts(firstDate);
  const secondDateParts = getBrasiliaDateParts(secondDate);

  return firstDateParts.year === secondDateParts.year && firstDateParts.month === secondDateParts.month;
}

export function isSameDay(firstDate: Date, secondDate: Date) {
  return getRoundKeyFromDate(firstDate) === getRoundKeyFromDate(secondDate);
}

export const weekdayLabels = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"] as const;
export const roundStartsAtLabel = "19:00";
export const roundEndsAtLabel = "19:00";
export const roundDurationDescription = `Cada rodada abre às 19:00 e fecha às 19:00 do dia seguinte, no horário de Brasília`;
