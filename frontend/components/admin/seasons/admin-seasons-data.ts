import { availableTransferClubs } from "@/components/switch-club/switch-club-data";
import { shuffle, STANDARD_CUP_NAMES } from "@/components/admin/seasons/admin-seasons-view";
import type {
  AdminSeason,
  AdminSeasonsApi,
  CupPreview,
  CupRules,
  NewCup,
  SeasonCompetition,
  SeasonRound,
  SeasonStart,
  SeasonStatus,
} from "@/lib/admin-seasons-api";
import { ApiError } from "@/lib/api-client";
import { addBrasiliaDays } from "@/lib/brasiliaTime";

const LEAGUE_NAME = "Liga Brazucagol";
const LEAGUE_ROUNDS_COUNT = 38;
const LEAGUE_MATCHES_COUNT = 1520;
const DIVISION_NAMES = ["Série A", "Série B", "Série C", "Série D"];
const MOCK_CUP_RULES: CupRules = {
  prizes: [
    { coins: 120_000, vipQuantity: 35 },
    { coins: 90_000, vipQuantity: 25 },
    { coins: 60_000, vipQuantity: 20 },
  ],
  repeatInNextSeason: true,
  usesSquads: false,
};
/** From the final to the first one, by the number of clubs that each one has. */
const CUP_ROUNDS = [
  { clubsCount: 2, slug: "final" },
  { clubsCount: 4, slug: "semifinal" },
  { clubsCount: 8, slug: "quarterfinal" },
  { clubsCount: 16, slug: "round_of_16" },
];

let createdIdsCount = 0;

function createMockId(): string {
  createdIdsCount += 1;

  return `mock-${createdIdsCount}`;
}

function createCompetition(
  status: SeasonStatus,
  competition: Pick<SeasonCompetition, "cupRules" | "name" | "totalMatches" | "type">,
): SeasonCompetition {
  return {
    ...competition,
    finishedMatches: status === "finished" ? competition.totalMatches : 0,
    id: createMockId(),
    status,
  };
}

function createMockLeague(status: SeasonStatus): SeasonCompetition {
  return createCompetition(status, {
    cupRules: null,
    name: LEAGUE_NAME,
    totalMatches: LEAGUE_MATCHES_COUNT,
    type: "league",
  });
}

function createMockCup(status: SeasonStatus, name: string, cupRules: CupRules): SeasonCompetition {
  return createCompetition(status, { cupRules, name, totalMatches: 80, type: "cup" });
}

let mockSeasons: AdminSeason[] = [
  {
    competitions: [createMockLeague("draft"), createMockCup("draft", "Copa do Brasil", MOCK_CUP_RULES)],
    endsAt: null,
    id: "2027-2028",
    name: "2027/2028",
    nextSeasonId: null,
    startsAt: null,
    status: "draft",
  },
  {
    competitions: [
      createMockLeague("in_progress"),
      createMockCup("in_progress", "Copa do Brasil", MOCK_CUP_RULES),
      createMockCup("scheduled", "Copa Brazuca", { ...MOCK_CUP_RULES, usesSquads: true }),
    ],
    endsAt: "2027-01-10T22:00:00.000Z",
    id: "2026-2027",
    name: "2026/2027",
    nextSeasonId: null,
    startsAt: "2026-11-20T22:00:00.000Z",
    status: "in_progress",
  },
  {
    competitions: [createMockLeague("finished"), createMockCup("finished", "Copa do Brasil", MOCK_CUP_RULES)],
    endsAt: "2026-11-19T22:00:00.000Z",
    id: "2025-2026",
    name: "2025/2026",
    nextSeasonId: "2026-2027",
    startsAt: "2026-10-01T22:00:00.000Z",
    status: "finished",
  },
];

/** The same refusal as the one of the server. */
function refuse(code: string): never {
  throw new ApiError({ responseBody: { error: code }, serverMessage: code, status: 409 });
}

function getMockSeason(seasonId: string): AdminSeason {
  return mockSeasons.find(({ id }) => id === seasonId) ?? refuse("season_not_found");
}

function changeSeason(seasonId: string, changedFields: Partial<AdminSeason>): void {
  mockSeasons = mockSeasons.map((season) => (season.id === seasonId ? { ...season, ...changedFields } : season));
}

function withStatus(competitions: SeasonCompetition[], status: SeasonStatus): SeasonCompetition[] {
  return competitions.map((competition) => ({ ...competition, status }));
}

function getMockCupRules({ name, prizes = [], usesSquads = false }: NewCup): CupRules {
  return STANDARD_CUP_NAMES.some((standardName) => standardName === name)
    ? { ...MOCK_CUP_RULES, usesSquads: name === "Copa Brazuca" }
    : { prizes, repeatInNextSeason: false, usesSquads };
}

/** The clubs that miss for a full first round skip it. */
function drawMockRounds(clubIds: string[]): CupPreview["rounds"] {
  const roundsCount = Math.max(1, Math.ceil(Math.log2(clubIds.length)));
  const rounds: CupPreview["rounds"] = [];

  for (let roundIndex = 0; roundIndex < roundsCount; roundIndex += 1) {
    const { clubsCount, slug } = CUP_ROUNDS[roundsCount - roundIndex - 1];
    const firstRoundMatchesCount = clubIds.length - clubsCount / 2;
    const matchesCount = roundIndex === 0 ? firstRoundMatchesCount : clubsCount / 2;
    const previousMatchesCount = rounds[roundIndex - 1]?.matches.length ?? 0;
    const skippedClubIds = roundIndex === 1 ? clubIds.slice(previousMatchesCount * 2) : [];

    function getParticipant(position: number) {
      if (roundIndex === 0) {
        return { clubId: clubIds[position], fromMatchIndex: null };
      }

      return position < previousMatchesCount
        ? { clubId: null, fromMatchIndex: position }
        : { clubId: skippedClubIds[position - previousMatchesCount] ?? null, fromMatchIndex: null };
    }

    rounds.push({
      matches: Array.from({ length: matchesCount }, (_, matchIndex) => {
        const home = getParticipant(matchIndex * 2);
        const away = getParticipant(matchIndex * 2 + 1);

        return {
          awayClubId: away.clubId,
          awayFromMatchIndex: away.fromMatchIndex,
          homeClubId: home.clubId,
          homeFromMatchIndex: home.fromMatchIndex,
        };
      }),
      slug,
    });
  }

  return rounds;
}

/** One round a day, first the ones of the league. */
function getMockCalendar({ competitions }: AdminSeason, startsAt: Date) {
  const rounds = competitions.flatMap((competition): Omit<SeasonRound, "date">[] =>
    competition.type === "league"
      ? Array.from({ length: LEAGUE_ROUNDS_COUNT }, (_, roundIndex) => ({
        competition,
        cupRound: null,
        leagueRound: roundIndex + 1,
      }))
      : [...CUP_ROUNDS].reverse().map(({ slug }) => ({ competition, cupRound: { slug }, leagueRound: null })),
  );

  return {
    endsAt: addBrasiliaDays(startsAt, rounds.length).toISOString(),
    rounds: rounds.map((round, roundIndex) => ({
      ...round,
      date: addBrasiliaDays(startsAt, roundIndex).toISOString(),
    })),
    startsAt: startsAt.toISOString(),
  };
}

/** Like the server: a season made by hand can stop the automatic one. */
function assertRolloverNotBlocked(skipRollover: boolean, otherSeasonsCount: number): void {
  if (!skipRollover && otherSeasonsCount > 0) {
    refuse("season_would_block_rollover");
  }
}

async function previewMockStart(seasonId: string, { skipRollover, startsAt }: SeasonStart) {
  assertRolloverNotBlocked(skipRollover, mockSeasons.length - 1);

  return getMockCalendar(getMockSeason(seasonId), startsAt);
}

/** Keeps the changes only until the page is reloaded. */
export const mockAdminSeasonsApi: AdminSeasonsApi = {
  async cancelSeasonStart(seasonId) {
    const { competitions } = getMockSeason(seasonId);
    changeSeason(seasonId, {
      competitions: withStatus(competitions, "draft"),
      endsAt: null,
      startsAt: null,
      status: "draft",
    });
  },
  async createCup(seasonId, cup) {
    const { competitions } = getMockSeason(seasonId);
    const createdCup = createMockCup("draft", cup.name, getMockCupRules(cup));
    changeSeason(seasonId, { competitions: [...competitions, createdCup] });

    return createdCup.id;
  },
  async createLeague(seasonId) {
    const { competitions } = getMockSeason(seasonId);
    changeSeason(seasonId, { competitions: [createMockLeague("draft"), ...competitions] });
  },
  async createSeason(name, skipRollover) {
    if (mockSeasons.some((season) => season.name === name)) {
      refuse("season_name_taken");
    }

    assertRolloverNotBlocked(skipRollover, mockSeasons.length);
    mockSeasons = [
      { competitions: [], endsAt: null, id: createMockId(), name, nextSeasonId: null, startsAt: null, status: "draft" },
      ...mockSeasons,
    ];
  },
  async deleteDraft(deletion) {
    if (deletion.type === "season") {
      mockSeasons = mockSeasons.filter(({ id }) => id !== deletion.seasonId);
      return;
    }

    const { competitions } = getMockSeason(deletion.seasonId);
    changeSeason(deletion.seasonId, { competitions: competitions.filter(({ id }) => id !== deletion.competitionId) });
  },
  async editCupRules(seasonId, cupId, changedRules) {
    const { competitions } = getMockSeason(seasonId);
    changeSeason(seasonId, {
      competitions: competitions.map((competition) =>
        competition.id === cupId && competition.cupRules
          ? { ...competition, cupRules: { ...competition.cupRules, ...changedRules } }
          : competition,
      ),
    });
  },
  getLatestSeasons: async (count) => ({ hasMore: mockSeasons.length > count, items: mockSeasons.slice(0, count) }),
  async previewCup(_seasonId, cup) {
    const clubIds = cup.clubIds ?? shuffle(availableTransferClubs.map(({ id }) => id));

    return { ...getMockCupRules(cup), clubIds, name: cup.name, rounds: drawMockRounds(clubIds) };
  },
  async previewCupRules(seasonId, cupId, changedRules) {
    const cup = getMockSeason(seasonId).competitions.find(({ id }) => id === cupId);

    return { ...(cup?.cupRules ?? MOCK_CUP_RULES), ...changedRules };
  },
  async previewDeletion(deletion) {
    return getMockSeason(deletion.seasonId).competitions.filter(
      ({ id }) => deletion.type === "season" || id === deletion.competitionId,
    );
  },
  async previewLeague() {
    const clubIds = shuffle(availableTransferClubs.map(({ id }) => id));

    // The mock data has fewer clubs than the league of the server.
    return {
      divisions: DIVISION_NAMES.map((name, divisionIndex) => ({
        clubIds: clubIds.filter((_, clubIndex) => clubIndex % DIVISION_NAMES.length === divisionIndex),
        matchesCount: LEAGUE_MATCHES_COUNT / DIVISION_NAMES.length,
        name,
        roundsCount: LEAGUE_ROUNDS_COUNT,
      })),
    };
  },
  previewRollover: async () => refuse("season_not_ended"),
  previewStart: previewMockStart,
  rolloverSeason: async () => refuse("season_not_ended"),
  async startSeason(seasonId, start) {
    const { endsAt, startsAt } = await previewMockStart(seasonId, start);
    const { competitions } = getMockSeason(seasonId);
    changeSeason(seasonId, {
      competitions: withStatus(competitions, "scheduled"),
      endsAt,
      startsAt,
      status: "scheduled",
    });
  },
};
