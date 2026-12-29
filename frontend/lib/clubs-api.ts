import { apiClient, ApiError, type createApiClient } from "./api-client.ts";
import { readList, type Unverified } from "./game-data-api.ts";
import { isPlayerItem, type PlayerItem } from "./inventory-api.ts";
import { isClubPlayer, type ClubPlayer } from "./transfer-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

/** The club of `GET /clubs/:clubId`. */
export type ClubDetails = {
  /** In the current season. `null` when there is none, or when the club is not in its league. */
  division: { name: string; number: number } | null;
  id: string;
  logoUrl: string | null;
  membersCount: number;
  name: string;
  /** Text that the server does not check: only use it as a color after checking it. */
  primaryColor: string;
  region: string | null;
  /** Only for the members of the club. */
  resources: { coins: number; vipsCount: number } | null;
  secondaryColor: string;
  stadium: string | null;
};

/** One player of `GET /clubs/:clubId/players`, which has the icon of the level but not its number. */
export type ClubMember = ClubPlayer & { levelIconUrl: string | null };

/** One item of `GET /clubs/:clubId/items`, equal to the ones of a player. */
export type ClubItem = PlayerItem;

export type ClubCupSquad = {
  maxPlayers: number;
  players: { id: string; name: string }[];
};

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isClubDetails(value: unknown): value is ClubDetails {
  const club = value as Unverified<ClubDetails>;
  const division = club?.division as Unverified<NonNullable<ClubDetails["division"]>>;
  const resources = club?.resources as Unverified<NonNullable<ClubDetails["resources"]>>;

  return (
    typeof club?.id === "string" &&
    typeof club.name === "string" &&
    typeof club.primaryColor === "string" &&
    typeof club.secondaryColor === "string" &&
    isStringOrNull(club.logoUrl) &&
    isStringOrNull(club.region) &&
    isStringOrNull(club.stadium) &&
    Number.isInteger(club.membersCount) &&
    (division === null || (typeof division?.name === "string" && Number.isInteger(division.number))) &&
    (resources === null || (Number.isInteger(resources?.coins) && Number.isInteger(resources?.vipsCount)))
  );
}

function isClubMember(value: unknown): value is ClubMember {
  return isClubPlayer(value) && isStringOrNull((value as Unverified<ClubMember>)?.levelIconUrl);
}

function isSquadPlayer(value: unknown): value is ClubCupSquad["players"][number] {
  const player = value as Unverified<ClubCupSquad["players"][number]>;

  return typeof player?.id === "string" && typeof player.name === "string";
}

export function getClubPath(clubId: string): `/${string}` {
  return `/clubs/${encodeURIComponent(clubId)}`;
}

export function createClubsApi(client: ApiClient) {
  return {
    /** `null` when it does not exist. Does not ask for a session, but only a member gets the `resources`. */
    async getClub(clubId: string, signal?: AbortSignal): Promise<ClubDetails | null> {
      let club: unknown;

      try {
        club = await client.get<unknown>(getClubPath(clubId), { signal });
      } catch (error) {
        // 400: the id in the address of the screen is not the id of a club.
        if (error instanceof ApiError && (error.status === 400 || error.status === 404)) {
          return null;
        }

        throw error;
      }

      if (!isClubDetails(club)) {
        throw new Error("The API answered with a club that cannot be read");
      }

      return club;
    },

    /** Every member, from the highest level to the lowest one. Does not ask for a session. */
    async getMembers(clubId: string, signal?: AbortSignal): Promise<ClubMember[]> {
      const response = await client.get<Unverified<{ players: unknown }>>(`${getClubPath(clubId)}/players`, { signal });

      return readList(response?.players, isClubMember);
    },

    /** Only for the president, the vice-president and the directors of the club. */
    async getItems(clubId: string, signal?: AbortSignal): Promise<ClubItem[]> {
      const response = await client.get<Unverified<{ items: unknown }>>(`${getClubPath(clubId)}/items`, { signal });

      return readList(response?.items, isPlayerItem);
    },

    /** Only for the members of the club. */
    async getCupSquad(clubId: string, cupId: string, signal?: AbortSignal): Promise<ClubCupSquad> {
      const response = await client.get<Unverified<ClubCupSquad>>(
        `${getClubPath(clubId)}/cups/${encodeURIComponent(cupId)}/squad`,
        { signal },
      );

      if (typeof response?.maxPlayers !== "number") {
        throw new Error("The API answered with a squad that cannot be read");
      }

      return { maxPlayers: response.maxPlayers, players: readList(response.players, isSquadPlayer) };
    },
  };
}

export const clubsApi = createClubsApi(apiClient);
