import { apiClient, ApiError, type createApiClient } from "./api-client.ts";
import { readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

/** The most seasons that `GET /seasons` returns in one page. */
const SEASONS_LIMIT = 100;

const MATCH_STATUSES = ["pending", "in_progress", "finished"] as const;
const SEASON_RECORD_TYPES = ["hour_goals", "round_goals"] as const;

export type ApiMatchStatus = (typeof MATCH_STATUSES)[number];

export type ApiClub = { id: string; logoUrl: string | null; name: string };

/** The dates are ISO strings, and `null` until the season is scheduled. */
export type Season = {
  endsAt: string | null;
  id: string;
  name: string;
  startsAt: string | null;
};

/** `GET /rounds/current`: the round in progress or, when there is none, the next one. */
export type CurrentRound = {
  endsAt: string;
  /** Counts the rounds of every competition of the season. */
  number: number;
  season: { id: string; name: string };
  startsAt: string;
  status: ApiMatchStatus;
};

export type League = {
  divisions: { name: string; number: number }[];
  id: string;
  name: string;
};

export type Cup = {
  id: string;
  name: string;
  /** Each club chooses its players, and only their goals add to its score. */
  usesSquads: boolean;
};

export type SeasonCompetitions = { cups: Cup[]; leagues: League[] };

type ApiMatch = {
  awayGoals: number;
  /** `null` until the season is scheduled. */
  date: string | null;
  homeGoals: number;
  id: string;
  status: ApiMatchStatus;
};

/** One match of `GET /leagues/:id/matches`. The first round is 0. */
export type LeagueMatch = ApiMatch & {
  awayClub: ApiClub;
  homeClub: ApiClub;
  leagueRound: number;
};

type CupSide = "A" | "B";

/** `club` is `null` until `fromMatch` has a winner. */
export type CupParticipant = {
  club: ApiClub | null;
  fromMatch: {
    awayClub: ApiClub | null;
    homeClub: ApiClub | null;
    matchNumber: number;
    roundSlug: string;
    side: CupSide;
  } | null;
};

export type CupMatch = ApiMatch & {
  away: CupParticipant;
  home: CupParticipant;
  isThirdPlace: boolean;
  /** Starts at 1 in each side of the bracket. */
  matchNumber: number;
  side: CupSide;
  winnerClub: ApiClub | null;
};

/** One round of `GET /cups/:id/bracket`, from the first round to the final. */
export type CupRound = {
  matches: CupMatch[];
  slug: string;
  /** How many clubs the round has room for: a power of two, 2 in the final. */
  totalClubs: number;
};

export type Standing = {
  clubId: string;
  clubLogoUrl: string | null;
  clubName: string;
  defeats: number;
  draws: number;
  goalsAgainst: number;
  goalsFor: number;
  matchesPlayed: number;
  points: number;
  position: number;
  wins: number;
};

export type DivisionStandings = { name: string; number: number; standings: Standing[] };

export type SeasonRecord = {
  goals: number;
  /** Empty when every holder deleted the account. */
  holders: { club: ApiClub | null; id: string; name: string }[];
  /** When the server saved this value: right after the hour or the round ended. A tie does not change it. */
  recordedAt: string;
  type: (typeof SEASON_RECORD_TYPES)[number];
};

function isDateText(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isClub(value: unknown): value is ApiClub {
  const club = value as Unverified<ApiClub>;

  return (
    typeof club?.id === "string" &&
    typeof club.name === "string" &&
    (club.logoUrl === null || typeof club.logoUrl === "string")
  );
}

function isClubOrNull(value: unknown): value is ApiClub | null {
  return value === null || isClub(value);
}

function isSeason(value: unknown): value is Season {
  const season = value as Unverified<Season>;

  return (
    typeof season?.id === "string" &&
    typeof season.name === "string" &&
    (season.startsAt === null || isDateText(season.startsAt)) &&
    (season.endsAt === null || isDateText(season.endsAt))
  );
}

export function isMatchStatus(value: unknown): value is ApiMatchStatus {
  return MATCH_STATUSES.some((matchStatus) => matchStatus === value);
}

function isCurrentRound(value: unknown): value is CurrentRound {
  const round = value as Unverified<CurrentRound>;
  const season = round?.season as Unverified<CurrentRound["season"]>;

  return (
    Number.isInteger(round?.number) &&
    isMatchStatus(round?.status) &&
    isDateText(round.startsAt) &&
    isDateText(round.endsAt) &&
    typeof season?.id === "string"
  );
}

function isDivision(value: unknown): value is League["divisions"][number] {
  const division = value as Unverified<League["divisions"][number]>;

  return Number.isInteger(division?.number) && typeof division?.name === "string";
}

function isCompetition(value: unknown): value is { id: string; name: string } {
  const competition = value as Unverified<{ id: string; name: string }>;

  return typeof competition?.id === "string" && typeof competition.name === "string";
}

function isCup(value: unknown): value is Cup {
  return isCompetition(value) && typeof (value as Unverified<Cup>)?.usesSquads === "boolean";
}

function isMatch(value: unknown): value is ApiMatch {
  const match = value as Unverified<ApiMatch>;

  return (
    typeof match?.id === "string" &&
    isMatchStatus(match.status) &&
    (match.date === null || isDateText(match.date)) &&
    Number.isInteger(match.homeGoals) &&
    Number.isInteger(match.awayGoals)
  );
}

function isLeagueMatch(value: unknown): value is LeagueMatch {
  const match = value as Unverified<LeagueMatch>;

  return isMatch(value) && Number.isInteger(match?.leagueRound) && isClub(match?.homeClub) && isClub(match.awayClub);
}

function isCupSide(value: unknown): value is CupSide {
  return value === "A" || value === "B";
}

function isCupParticipant(value: unknown): value is CupParticipant {
  const participant = value as Unverified<CupParticipant>;
  const fromMatch = participant?.fromMatch as Unverified<NonNullable<CupParticipant["fromMatch"]>>;

  return (
    isClubOrNull(participant?.club) &&
    (fromMatch === null ||
      (Number.isInteger(fromMatch?.matchNumber) &&
        typeof fromMatch?.roundSlug === "string" &&
        isCupSide(fromMatch.side) &&
        isClubOrNull(fromMatch.homeClub) &&
        isClubOrNull(fromMatch.awayClub)))
  );
}

function isCupMatch(value: unknown): value is CupMatch {
  const match = value as Unverified<CupMatch>;

  return (
    isMatch(value) &&
    typeof match?.isThirdPlace === "boolean" &&
    Number.isInteger(match.matchNumber) &&
    isCupSide(match.side) &&
    isCupParticipant(match.home) &&
    isCupParticipant(match.away) &&
    isClubOrNull(match.winnerClub)
  );
}

function isStanding(value: unknown): value is Standing {
  const standing = value as Unverified<Standing>;

  return (
    typeof standing?.clubId === "string" &&
    typeof standing.clubName === "string" &&
    (standing.clubLogoUrl === null || typeof standing.clubLogoUrl === "string") &&
    [
      standing.defeats,
      standing.draws,
      standing.goalsAgainst,
      standing.goalsFor,
      standing.matchesPlayed,
      standing.points,
      standing.position,
      standing.wins,
    ].every(Number.isInteger)
  );
}

function isSeasonRecord(value: unknown): value is Omit<SeasonRecord, "holders"> {
  const record = value as Unverified<SeasonRecord>;

  return (
    SEASON_RECORD_TYPES.some((recordType) => recordType === record?.type) &&
    Number.isInteger(record?.goals) &&
    isDateText(record?.recordedAt)
  );
}

function isRecordHolder(value: unknown): value is SeasonRecord["holders"][number] {
  const holder = value as Unverified<SeasonRecord["holders"][number]>;

  return typeof holder?.id === "string" && typeof holder.name === "string" && isClubOrNull(holder.club);
}

function isCupRound(value: unknown): value is { key: string; totalClubs: number } {
  const round = value as Unverified<{ key: string; totalClubs: number }>;

  return typeof round?.key === "string" && Number.isInteger(round.totalClubs);
}

function readEntity<Entity>(value: unknown, isEntity: (value: unknown) => value is Entity): Entity {
  if (!isEntity(value)) {
    throw new Error("The API answered with something that cannot be read");
  }

  return value;
}

/** Like `readList`, for entries that have lists of their own: `readEntry` throws when it cannot read one. */
function readNestedList<Entry>(list: unknown, readEntry: (value: unknown) => Entry): Entry[] {
  if (!Array.isArray(list)) {
    throw new Error("The API answered without the list");
  }

  const entries = list.flatMap((value) => {
    try {
      return [readEntry(value)];
    } catch {
      return [];
    }
  });

  if (list.length > 0 && entries.length === 0) {
    throw new Error("The API answered with a list that cannot be read");
  }

  return entries;
}

function readLeague(value: unknown): League {
  const league = readEntity(value, isCompetition);

  return { ...league, divisions: readList((league as Unverified<League>)?.divisions, isDivision) };
}

function readDivisionStandings(value: unknown): DivisionStandings {
  const division = readEntity(value, isDivision);

  return { ...division, standings: readList((division as Unverified<DivisionStandings>)?.standings, isStanding) };
}

function readSeasonRecord(value: unknown): SeasonRecord {
  const record = readEntity(value, isSeasonRecord);

  return { ...record, holders: readList((record as Unverified<SeasonRecord>)?.holders, isRecordHolder) };
}

function readCupRound(value: unknown): CupRound {
  const { key, totalClubs } = readEntity(value, isCupRound);
  const { matchesSideA, matchesSideB } = value as { matchesSideA?: unknown; matchesSideB?: unknown };

  if (!Array.isArray(matchesSideA) || !Array.isArray(matchesSideB)) {
    throw new Error("The API answered with a cup round without its matches");
  }

  return { matches: readList([...matchesSideA, ...matchesSideB], isCupMatch), slug: key, totalClubs };
}

/** The endpoints answer 404 when there is nothing to show yet, such as a cup without matches. */
async function readUnlessMissing<ResponseBody, Value>(
  request: Promise<ResponseBody>,
  read: (responseBody: ResponseBody) => Value,
): Promise<Value | null> {
  let responseBody: ResponseBody;

  try {
    responseBody = await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }

    throw error;
  }

  return read(responseBody);
}

/** Seasons, rounds, leagues and cups. These endpoints do not ask for a session. */
export function createCompetitionsApi(client: ApiClient) {
  return {
    /** Newest first. */
    async getSeasons(signal?: AbortSignal): Promise<Season[]> {
      const response = await client.get<Unverified<{ seasons: Season[] }>>("/seasons", {
        query: { limit: SEASONS_LIMIT },
        signal,
      });

      return readList(response?.seasons, isSeason);
    },

    /** The season being played or, between two seasons, the next one or the last one. */
    getCurrentSeason: (signal?: AbortSignal): Promise<Season | null> =>
      readUnlessMissing(client.get("/seasons/current", { signal }), (response) => readEntity(response, isSeason)),

    getCurrentRound: (signal?: AbortSignal): Promise<CurrentRound | null> =>
      readUnlessMissing(client.get("/rounds/current", { signal }), (response) => readEntity(response, isCurrentRound)),

    async getSeasonCompetitions(seasonId: string, signal?: AbortSignal): Promise<SeasonCompetitions> {
      const response = await client.get<Unverified<SeasonCompetitions>>(`/seasons/${seasonId}/competitions`, { signal });

      return { cups: readList(response?.cups, isCup), leagues: readNestedList(response?.leagues, readLeague) };
    },

    /** No record until somebody scores in the season. */
    async getSeasonRecords(seasonId: string, signal?: AbortSignal): Promise<SeasonRecord[]> {
      const response = await client.get<Unverified<{ records: SeasonRecord[] }>>(`/seasons/${seasonId}/records`, { signal });

      return readNestedList(response?.records, readSeasonRecord);
    },

    /** Every division of the league, the best one first. */
    async getLeagueStandings(leagueId: string, signal?: AbortSignal): Promise<DivisionStandings[]> {
      const response = await client.get<Unverified<{ divisions: DivisionStandings[] }>>(
        `/competitions/${leagueId}/standings`,
        { signal },
      );

      return readNestedList(response?.divisions, readDivisionStandings);
    },

    /** Every match of one division, from the first round to the last one. */
    async getLeagueMatches(leagueId: string, divisionNumber: number, signal?: AbortSignal): Promise<LeagueMatch[]> {
      const matches = await readUnlessMissing(
        client.get<Unverified<{ rounds: unknown }>>(`/leagues/${leagueId}/matches`, {
          query: { divisionNumber },
          signal,
        }),
        (response) =>
          readNestedList(response?.rounds, (round) =>
            readList((round as Unverified<{ matches: LeagueMatch[] }>)?.matches, isLeagueMatch),
          ).flat(),
      );

      return matches ?? [];
    },

    /** From the first round to the final. The third-place match is in the round of the final. */
    async getCupRounds(cupId: string, signal?: AbortSignal): Promise<CupRound[]> {
      const rounds = await readUnlessMissing(
        client.get<Unverified<{ brackets: unknown }>>(`/cups/${cupId}/bracket`, { signal }),
        (response) => readNestedList(response?.brackets, readCupRound),
      );

      return rounds ?? [];
    },
  };
}

export const competitionsApi = createCompetitionsApi(apiClient);
