import type { createApiClient } from "./api-client.ts";
import { readClubKit, type ClubKit } from "./club-kit.ts";
import type { Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

const REQUEST_TIMEOUT_MILLISECONDS = 8_000;

/** The logged in player. Only the fields of `GET /players/me` that the app uses. */
export type PlayerProfile = {
  /** `null` when the player has no club. */
  club: {
    id: string;
    /** `null` when the club has none, when it cannot be read and in an older backend. */
    kit: ClubKit | null;
    logoUrl: string | null;
    name: string;
    /** Any text, or missing in an older backend: check it before it goes to a style. */
    primaryColor?: string;
    role: string | null;
  } | null;
  id: string;
  /** In the clock of the server, when it answered. */
  isVipActive: boolean;
  level: {
    iconUrl: string | null;
    /** The number of the level. */
    id: number;
    name: string | null;
    /** `null` in the last level. */
    nextLevelRequiredTotalGoals: number | null;
  };
  name: string;
  /** `null` when no season has started. */
  seasonGoals: number | null;
  /** With the goals of the match in progress. */
  totalGoals: number;
  /** `null` when the player never had a VIP. It is in the past when the VIP ended. */
  vipExpiresAt: Date | null;
};

type PlayerProfileResponse = Omit<PlayerProfile, "vipExpiresAt"> & { vipExpiresAt: string | null };

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isIntegerOrNull(value: unknown): value is number | null {
  return value === null || Number.isInteger(value);
}

function isPlayerProfileResponse(value: unknown): value is PlayerProfileResponse {
  const profile = value as Unverified<PlayerProfileResponse>;
  const club = profile?.club as Unverified<NonNullable<PlayerProfileResponse["club"]>>;
  const level = profile?.level as Unverified<PlayerProfileResponse["level"]>;

  return (
    typeof profile?.id === "string" &&
    typeof profile.name === "string" &&
    Number.isInteger(profile.totalGoals) &&
    isIntegerOrNull(profile.seasonGoals) &&
    typeof profile.isVipActive === "boolean" &&
    isStringOrNull(profile.vipExpiresAt) &&
    (profile.vipExpiresAt === null || !Number.isNaN(Date.parse(profile.vipExpiresAt))) &&
    Number.isInteger(level?.id) &&
    isStringOrNull(level?.name) &&
    isStringOrNull(level?.iconUrl) &&
    isIntegerOrNull(level?.nextLevelRequiredTotalGoals) &&
    (club === null ||
      (typeof club?.id === "string" &&
        typeof club.name === "string" &&
        isStringOrNull(club.logoUrl) &&
        (club.primaryColor === undefined || typeof club.primaryColor === "string") &&
        isStringOrNull(club.role)))
  );
}

export function createPlayerProfileApi(client: ApiClient) {
  return {
    /** Throws when the answer cannot be read. */
    async getPlayerProfile(): Promise<PlayerProfile> {
      const response = await client.get<unknown>("/players/me", {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
      });

      if (!isPlayerProfileResponse(response)) {
        throw new Error("The API answered with a profile that cannot be read");
      }

      const { club, id, isVipActive, level, name, seasonGoals, totalGoals, vipExpiresAt } = response;

      return {
        club: club && { ...club, kit: readClubKit(club.kit) },
        id,
        isVipActive,
        level,
        name,
        seasonGoals,
        totalGoals,
        vipExpiresAt: vipExpiresAt === null ? null : new Date(vipExpiresAt),
      };
    },
  };
}

export type PlayerProfileApi = ReturnType<typeof createPlayerProfileApi>;
