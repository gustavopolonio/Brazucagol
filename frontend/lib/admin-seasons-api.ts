import { getFirstEntries } from "./admin-list-api.ts";
import { apiClient, type createApiClient } from "./api-client.ts";
import { isDateText, type Unverified } from "./game-data-api.ts";
import type { ListStart } from "./growing-list.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "delete" | "get" | "patch" | "post">;

/** `draft` is a season, or a competition, whose rounds have no dates yet. */
const SEASON_STATUSES = ["draft", "scheduled", "in_progress", "finished"] as const;

export type SeasonStatus = (typeof SEASON_STATUSES)[number];

/** `vipQuantity` is a number of VIPs of 24 hours. */
export type CupPrize = { coins: number; vipQuantity: number };

export type CupRules = {
  /** By placement: champion, finalist and third place. A placement without a prize is not in the list. */
  prizes: CupPrize[];
  repeatInNextSeason: boolean;
  /** Only the goals of the players picked by each club add to its score. */
  usesSquads: boolean;
};

export type SeasonCompetition = {
  /** `null` in the league. */
  cupRules: CupRules | null;
  finishedMatches: number;
  id: string;
  name: string;
  status: SeasonStatus;
  totalMatches: number;
  type: "cup" | "league";
};

/** One season of `GET /admin/seasons`. The dates are `null` in a draft. */
export type AdminSeason = {
  competitions: SeasonCompetition[];
  endsAt: string | null;
  id: string;
  name: string;
  /** The season that was created from this one when it ended. */
  nextSeasonId: string | null;
  startsAt: string | null;
  status: SeasonStatus;
};

export type LeaguePreview = {
  /** The best division first. */
  divisions: { clubIds: string[]; matchesCount: number; name: string; roundsCount: number }[];
};

export type NewCup = {
  /** In the order of the draw. A random draw of every active club when it is not sent. */
  clubIds?: string[];
  name: string;
  /** This and `usesSquads` are refused in Copa do Brasil and in Copa Brazuca, which have rules of their own. */
  prizes?: CupPrize[];
  usesSquads?: boolean;
};

/** A club is `null` until the match at that index of the previous round has a winner. */
export type CupPreviewMatch = {
  awayClubId: string | null;
  awayFromMatchIndex: number | null;
  homeClubId: string | null;
  homeFromMatchIndex: number | null;
};

export type CupPreview = CupRules & {
  clubIds: string[];
  name: string;
  rounds: { matches: CupPreviewMatch[]; slug: string }[];
};

export type SeasonRound = {
  competition: Pick<SeasonCompetition, "id" | "name" | "type">;
  /** Only in a round of a cup. */
  cupRound: { slug: string } | null;
  date: string;
  /** Only in a round of the league. */
  leagueRound: number | null;
};

export type SeasonStart = { skipRollover: boolean; startsAt: Date };

export type StartPreview = { endsAt: string; rounds: SeasonRound[]; startsAt: string };

export type RolloverPreview = { endsAt: string; seasonName: string; startsAt: string };

/** What can be deleted while the season is a draft. */
export type SeasonDeletion =
  | { competitionId: string; seasonId: string; type: "cup" | "league" }
  | { seasonId: string; type: "season" };

/** The competitions that are deleted. */
export type DeletionPreview = Pick<SeasonCompetition, "name" | "totalMatches">[];

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isIntegerOrNull(value: unknown): value is number | null {
  return value === null || Number.isInteger(value);
}

function isListOf<Item>(value: unknown, isItem: (item: unknown) => item is Item): value is Item[] {
  return Array.isArray(value) && value.every(isItem);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isCupPrize(value: unknown): value is CupPrize {
  const prize = value as Unverified<CupPrize>;

  return Number.isInteger(prize?.coins) && Number.isInteger(prize?.vipQuantity);
}

function isCupRules(value: unknown): value is CupRules {
  const cupRules = value as Unverified<CupRules>;

  return (
    isListOf(cupRules?.prizes, isCupPrize) &&
    typeof cupRules?.repeatInNextSeason === "boolean" &&
    typeof cupRules.usesSquads === "boolean"
  );
}

function isSeasonStatus(value: unknown): value is SeasonStatus {
  return SEASON_STATUSES.some((status) => status === value);
}

function isSeasonCompetition(value: unknown): value is SeasonCompetition {
  const competition = value as Unverified<SeasonCompetition>;

  return (
    typeof competition?.id === "string" &&
    typeof competition.name === "string" &&
    isSeasonStatus(competition.status) &&
    Number.isInteger(competition.finishedMatches) &&
    Number.isInteger(competition.totalMatches) &&
    (competition.type === "league" || (competition.type === "cup" && isCupRules(competition.cupRules)))
  );
}

/** With every competition: a season that hides one of them would be misleading. */
function isAdminSeason(value: unknown): value is AdminSeason {
  const season = value as Unverified<AdminSeason>;

  return (
    typeof season?.id === "string" &&
    typeof season.name === "string" &&
    isSeasonStatus(season.status) &&
    (season.startsAt === null || isDateText(season.startsAt)) &&
    (season.endsAt === null || isDateText(season.endsAt)) &&
    isStringOrNull(season.nextSeasonId) &&
    isListOf(season.competitions, isSeasonCompetition)
  );
}

type DivisionResponse = { clubIds: string[]; name: string; rounds: { matches: unknown[] }[] };

function isDivisionRound(value: unknown): value is DivisionResponse["rounds"][number] {
  return Array.isArray((value as Unverified<{ matches: unknown[] }>)?.matches);
}

function isDivision(value: unknown): value is DivisionResponse {
  const division = value as Unverified<DivisionResponse>;

  return (
    typeof division?.name === "string" &&
    isListOf(division.clubIds, isString) &&
    isListOf(division.rounds, isDivisionRound)
  );
}

function isCupPreviewMatch(value: unknown): value is CupPreviewMatch {
  const match = value as Unverified<CupPreviewMatch>;

  return (
    isStringOrNull(match?.homeClubId) &&
    isStringOrNull(match?.awayClubId) &&
    isIntegerOrNull(match?.homeFromMatchIndex) &&
    isIntegerOrNull(match?.awayFromMatchIndex)
  );
}

function isCupPreviewRound(value: unknown): value is CupPreview["rounds"][number] {
  const round = value as Unverified<CupPreview["rounds"][number]>;

  return typeof round?.slug === "string" && isListOf(round.matches, isCupPreviewMatch);
}

function isCupPreview(value: unknown): value is CupPreview {
  const cup = value as Unverified<CupPreview>;

  return (
    isCupRules(value) &&
    typeof cup?.name === "string" &&
    isListOf(cup.clubIds, isString) &&
    isListOf(cup.rounds, isCupPreviewRound)
  );
}

function isSeasonRound(value: unknown): value is SeasonRound {
  const round = value as Unverified<SeasonRound>;
  const competition = round?.competition as Unverified<SeasonRound["competition"]>;
  const cupRound = round?.cupRound as Unverified<NonNullable<SeasonRound["cupRound"]>>;

  return (
    isDateText(round?.date) &&
    typeof competition?.id === "string" &&
    typeof competition.name === "string" &&
    isIntegerOrNull(round?.leagueRound) &&
    (cupRound === null || typeof cupRound?.slug === "string")
  );
}

function isStartPreview(value: unknown): value is StartPreview {
  const start = value as Unverified<StartPreview>;

  return isDateText(start?.startsAt) && isDateText(start?.endsAt) && isListOf(start?.rounds, isSeasonRound);
}

function isRolloverPreview(value: unknown): value is RolloverPreview {
  const rollover = value as Unverified<RolloverPreview>;

  return typeof rollover?.seasonName === "string" && isDateText(rollover.startsAt) && isDateText(rollover.endsAt);
}

function isDeletedCompetition(value: unknown): value is DeletionPreview[number] {
  const competition = value as Unverified<DeletionPreview[number]>;

  return typeof competition?.name === "string" && Number.isInteger(competition.totalMatches);
}

/** An answer that cannot be read is never shown as a preview. */
function readPreview<Preview>(value: unknown, isPreview: (value: unknown) => value is Preview): Preview {
  if (!isPreview(value)) {
    throw new Error("The API answered with a preview that cannot be read");
  }

  return value;
}

function getSeasonPath(seasonId: string): `/${string}` {
  return `/admin/seasons/${encodeURIComponent(seasonId)}`;
}

function getCupPath(seasonId: string, cupId: string): `/${string}` {
  return `${getSeasonPath(seasonId)}/cups/${encodeURIComponent(cupId)}`;
}

function getDeletionPath(deletion: SeasonDeletion): `/${string}` {
  const seasonPath = getSeasonPath(deletion.seasonId);

  return deletion.type === "season"
    ? seasonPath
    : `${seasonPath}/${deletion.type}s/${encodeURIComponent(deletion.competitionId)}`;
}

/**
 * Only for an admin: the API answers 403 to anyone else. Each `preview...` sends `dryRun`, which saves nothing and
 * fails for the same reasons as the action.
 */
export function createAdminSeasonsApi(client: ApiClient) {
  return {
    /** The first `count` seasons: the ones without dates, and then from the last one that starts to the first one. */
    getLatestSeasons(count: number, signal?: AbortSignal): Promise<ListStart<AdminSeason>> {
      return getFirstEntries(client, "/admin/seasons", "seasons", isAdminSeason, count, { signal });
    },

    /** There is no preview: a season is created empty, and can be deleted. */
    async createSeason(name: string, skipRollover: boolean): Promise<void> {
      await client.post("/admin/seasons", { body: { name, skipRollover } });
    },

    async previewLeague(seasonId: string, signal?: AbortSignal): Promise<LeaguePreview> {
      const response = await client.post<Unverified<{ divisions: unknown }>>(`${getSeasonPath(seasonId)}/leagues`, {
        body: { dryRun: true },
        signal,
      });

      return {
        divisions: readPreview(response?.divisions, (value) => isListOf(value, isDivision)).map(
          ({ clubIds, name, rounds }) => ({
            clubIds,
            matchesCount: rounds.reduce((matchesCount, { matches }) => matchesCount + matches.length, 0),
            name,
            roundsCount: rounds.length,
          }),
        ),
      };
    },

    /** With the clubs of the preview in the same order, the matches are the same too. */
    async createLeague(seasonId: string, { divisions }: LeaguePreview): Promise<void> {
      await client.post(`${getSeasonPath(seasonId)}/leagues`, {
        body: { confirm: true, divisionClubIds: divisions.map(({ clubIds }) => clubIds) },
      });
    },

    async previewCup(seasonId: string, cup: NewCup, signal?: AbortSignal): Promise<CupPreview> {
      const response = await client.post<unknown>(`${getSeasonPath(seasonId)}/cups`, {
        body: { ...cup, dryRun: true },
        signal,
      });

      return readPreview(response, isCupPreview);
    },

    /** With the clubs of the preview in the same order, the bracket is the same. Returns the id, or `null` when unknown. */
    async createCup(seasonId: string, cup: NewCup): Promise<string | null> {
      const response = await client.post<Unverified<{ id: string }>>(`${getSeasonPath(seasonId)}/cups`, {
        body: { ...cup, confirm: true },
      });

      return typeof response?.id === "string" ? response.id : null;
    },

    /** Returns all the rules, with the changed ones. */
    async previewCupRules(
      seasonId: string,
      cupId: string,
      changedRules: Partial<CupRules>,
      signal?: AbortSignal,
    ): Promise<CupRules> {
      const response = await client.patch<unknown>(getCupPath(seasonId, cupId), {
        body: { ...changedRules, dryRun: true },
        signal,
      });

      return readPreview(response, isCupRules);
    },

    /** The rules that are not in `changedRules`, which cannot be empty, stay as they are. */
    async editCupRules(seasonId: string, cupId: string, changedRules: Partial<CupRules>): Promise<void> {
      await client.patch(getCupPath(seasonId, cupId), { body: { ...changedRules, confirm: true } });
    },

    async previewStart(seasonId: string, start: SeasonStart, signal?: AbortSignal): Promise<StartPreview> {
      const response = await client.post<unknown>(`${getSeasonPath(seasonId)}/start`, {
        body: { ...start, dryRun: true },
        signal,
      });

      return readPreview(response, isStartPreview);
    },

    /** Gives a date to every round. Until the first one starts it can be sent again, with another date. */
    async startSeason(seasonId: string, start: SeasonStart): Promise<void> {
      await client.post(`${getSeasonPath(seasonId)}/start`, { body: { ...start, confirm: true } });
    },

    /** Takes the dates away. The API has no preview of it. */
    async cancelSeasonStart(seasonId: string): Promise<void> {
      await client.post(`${getSeasonPath(seasonId)}/cancel-start`, { body: { confirm: true } });
    },

    async previewRollover(seasonId: string, signal?: AbortSignal): Promise<RolloverPreview> {
      const response = await client.post<unknown>(`${getSeasonPath(seasonId)}/rollover`, {
        body: { dryRun: true },
        signal,
      });

      return readPreview(response, isRolloverPreview);
    },

    /** Creates the season that follows this one. */
    async rolloverSeason(seasonId: string): Promise<void> {
      await client.post(`${getSeasonPath(seasonId)}/rollover`, { body: { confirm: true } });
    },

    async previewDeletion(deletion: SeasonDeletion, signal?: AbortSignal): Promise<DeletionPreview> {
      const response = await client.delete<unknown>(getDeletionPath(deletion), { body: { dryRun: true }, signal });

      return readPreview(
        deletion.type === "season" ? (response as Unverified<{ competitions: unknown }>)?.competitions : [response],
        (value) => isListOf(value, isDeletedCompetition),
      );
    },

    async deleteDraft(deletion: SeasonDeletion): Promise<void> {
      await client.delete(getDeletionPath(deletion), { body: { confirm: true } });
    },
  };
}

export type AdminSeasonsApi = ReturnType<typeof createAdminSeasonsApi>;

export const adminSeasonsApi = createAdminSeasonsApi(apiClient);
