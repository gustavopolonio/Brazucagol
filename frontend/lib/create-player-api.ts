import { apiClient, type createApiClient } from "./api-client.ts";
import { readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

/** The most clubs that the API returns in one page. */
const PAGE_LIMIT = 100;

/** Only so that a server that repeats the same page forever cannot keep the app loading. */
const MAX_PAGES = 20;

type ClubDivision = {
  name: string;
  number: number;
};

/** One club of `GET /clubs`. The colors are free text in the server. */
export type JoinableClub = {
  /** `null` when the club is in no league of the current season. */
  division: ClubDivision | null;
  id: string;
  logoUrl: string | null;
  name: string;
  primaryColor: string;
  region: string | null;
  secondaryColor: string;
  stadium: string | null;
};

/** What only `GET /clubs/:clubId` says about a club. */
export type ClubDetails = {
  membersCount: number;
  /** `null` when the club has none. */
  president: { name: string } | null;
};

/** The body of `POST /players`. It has no avatar, because the server only accepts the 2D one (#152). */
export type NewPlayer = {
  clubId: string;
  playerName: string;
};

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isDivisionOrNull(value: unknown): value is ClubDivision | null {
  const division = value as Unverified<ClubDivision>;

  return value === null || (typeof division?.name === "string" && Number.isInteger(division.number));
}

function isJoinableClub(value: unknown): value is JoinableClub {
  const club = value as Unverified<JoinableClub>;

  return (
    typeof club?.id === "string" &&
    typeof club.name === "string" &&
    typeof club.primaryColor === "string" &&
    typeof club.secondaryColor === "string" &&
    isStringOrNull(club.logoUrl) &&
    isStringOrNull(club.region) &&
    isStringOrNull(club.stadium) &&
    isDivisionOrNull(club.division)
  );
}

function isClubDetails(value: unknown): value is ClubDetails {
  const details = value as Unverified<ClubDetails>;
  const president = details?.president as Unverified<NonNullable<ClubDetails["president"]>>;

  return Number.isInteger(details?.membersCount) && (president === null || typeof president?.name === "string");
}

/** What a user without a player needs to create one. */
export function createCreatePlayerApi(client: ApiClient) {
  return {
    /** Every club, in alphabetical order. A new player can join any of them. */
    async getClubs(signal?: AbortSignal): Promise<JoinableClub[]> {
      const clubs: unknown[] = [];

      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const response = await client.get<Unverified<{ clubs: unknown }>>("/clubs", {
          query: { limit: PAGE_LIMIT, page },
          signal,
        });
        const pageClubs = response?.clubs;

        if (!Array.isArray(pageClubs)) {
          throw new Error("The API answered without the list");
        }

        clubs.push(...pageClubs);

        if (pageClubs.length < PAGE_LIMIT) {
          break;
        }
      }

      return readList(clubs, isJoinableClub);
    },

    async getClubDetails(clubId: string, signal?: AbortSignal): Promise<ClubDetails> {
      const response = await client.get<unknown>(`/clubs/${clubId}`, { signal });

      if (!isClubDetails(response)) {
        throw new Error("The API answered with a club that cannot be read");
      }

      return response;
    },

    /** The server puts the player in the club and gives the free transfer pass. */
    async createPlayer({ clubId, playerName }: NewPlayer): Promise<void> {
      await client.post("/players", { body: { clubId, playerName } });
    },
  };
}

export const createPlayerApi = createCreatePlayerApi(apiClient);
