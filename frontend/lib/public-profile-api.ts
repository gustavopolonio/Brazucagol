import type { Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";
import { completeAvatar3dConfig } from "../components/avatar3d/avatar3dOptions.ts";
import { isPlayerAchievement, type PlayerAchievement } from "./achievements-api.ts";
import { apiClient, ApiError, type createApiClient } from "./api-client.ts";
import { readClubKit, type ClubKit } from "./club-kit.ts";
import { isDateText, readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

export type ProfileClub = { id: string; logoUrl: string | null; name: string };

export type ProfileConversion = { attempts: number; goals: number };

/** How many times the player ended a ranking in one position. */
export type PlacementCount = { placement: number; timesCount: number };

export type ClubTitle = { competitionName: string; competitionType: string; titlesCount: number };

export type SeasonPlacement = { placement: number; seasonName: string };

export type ProfileTransfer = { fromClub: ProfileClub; toClub: ProfileClub; transferredAt: string };

export type ProfileStats = {
  /** Start of the first match in which the player tried a goal. */
  firstMatchAt: string | null;
  freeKick: ProfileConversion;
  hourGoals: number;
  penalty: ProfileConversion;
  /** In the all-time ranking. */
  rankingPosition: number | null;
  /** `null` when no round is in progress. */
  roundGoals: number | null;
  /** `null` when no season has started. */
  seasonGoals: number | null;
  /** Like the attempts, with the match in progress. */
  totalGoals: number;
  trail: ProfileConversion;
};

/** `GET /players/:playerId/profile`: what anyone can know about a player. */
export type PublicPlayerProfile = {
  /** Every achievement of the game, also the locked ones. */
  achievements: PlayerAchievement[];
  /** The default one when the player never saved another. */
  avatar: Avatar3dConfig;
  /** `null` when the player has no club. Its `kit` is `null` when the club has none or when it cannot be read. */
  club: (ProfileClub & { kit: ClubKit | null; role: string }) | null;
  clubTitles: ClubTitle[];
  id: string;
  /** The account was deleted. `name` is a placeholder, and there is no avatar and no club. */
  isDeleted: boolean;
  level: { iconUrl: string | null; id: number; name: string | null };
  name: string;
  /** Only the positions that the player already had, from the best one. */
  rankingPlacements: { hour: PlacementCount[]; round: PlacementCount[]; season: PlacementCount[] };
  /** From the newest season to the oldest one. */
  seasonPlacements: SeasonPlacement[];
  stats: ProfileStats;
  /** From the newest to the oldest. */
  transfers: ProfileTransfer[];
};

type ProfileSummary = Pick<PublicPlayerProfile, "club" | "id" | "level" | "name" | "stats">;

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isIntegerOrNull(value: unknown): value is number | null {
  return value === null || Number.isInteger(value);
}

function isClub(value: unknown): value is ProfileClub {
  const club = value as Unverified<ProfileClub>;

  return typeof club?.id === "string" && typeof club.name === "string" && isStringOrNull(club.logoUrl);
}

function isConversion(value: unknown): value is ProfileConversion {
  const conversion = value as Unverified<ProfileConversion>;

  return Number.isInteger(conversion?.goals) && Number.isInteger(conversion?.attempts);
}

function isStats(value: unknown): value is ProfileStats {
  const stats = value as Unverified<ProfileStats>;

  return (
    Number.isInteger(stats?.totalGoals) &&
    Number.isInteger(stats?.hourGoals) &&
    isIntegerOrNull(stats?.seasonGoals) &&
    isIntegerOrNull(stats?.roundGoals) &&
    isIntegerOrNull(stats?.rankingPosition) &&
    (stats?.firstMatchAt === null || isDateText(stats?.firstMatchAt)) &&
    isConversion(stats?.penalty) &&
    isConversion(stats?.freeKick) &&
    isConversion(stats?.trail)
  );
}

function isProfileSummary(value: unknown): value is ProfileSummary {
  const profile = value as Unverified<ProfileSummary>;
  const level = profile?.level as Unverified<ProfileSummary["level"]>;

  return (
    typeof profile?.id === "string" &&
    typeof profile.name === "string" &&
    Number.isInteger(level?.id) &&
    isStringOrNull(level?.name) &&
    isStringOrNull(level?.iconUrl) &&
    (profile.club === null ||
      (isClub(profile.club) && typeof (profile.club as Unverified<{ role: string }>)?.role === "string")) &&
    isStats(profile.stats)
  );
}

function isPlacementCount(value: unknown): value is PlacementCount {
  const placementCount = value as Unverified<PlacementCount>;

  return Number.isInteger(placementCount?.placement) && Number.isInteger(placementCount?.timesCount);
}

function isClubTitle(value: unknown): value is ClubTitle {
  const clubTitle = value as Unverified<ClubTitle>;

  return (
    typeof clubTitle?.competitionName === "string" &&
    typeof clubTitle.competitionType === "string" &&
    Number.isInteger(clubTitle.titlesCount)
  );
}

function isSeasonPlacement(value: unknown): value is SeasonPlacement {
  const seasonPlacement = value as Unverified<SeasonPlacement>;

  return typeof seasonPlacement?.seasonName === "string" && Number.isInteger(seasonPlacement.placement);
}

function isTransfer(value: unknown): value is ProfileTransfer {
  const transfer = value as Unverified<ProfileTransfer>;

  return isClub(transfer?.fromClub) && isClub(transfer.toClub) && isDateText(transfer.transferredAt);
}

function readProfile(response: unknown): PublicPlayerProfile {
  if (!isProfileSummary(response)) {
    throw new Error("The API answered with a profile that cannot be read");
  }

  const { achievements, avatar, clubTitles, isDeleted, rankingPlacements, seasonPlacements, transfers } =
    response as Unverified<PublicPlayerProfile> & object;
  const placements = rankingPlacements as Unverified<PublicPlayerProfile["rankingPlacements"]>;
  const { club, id, level, name, stats } = response;

  return {
    achievements: readList(achievements, isPlayerAchievement),
    avatar: completeAvatar3dConfig(avatar as Partial<Record<keyof Avatar3dConfig, unknown>> | null),
    club: club && { ...club, kit: readClubKit(club.kit) },
    clubTitles: readList(clubTitles, isClubTitle),
    id,
    // Missing in an older backend, which has no profile of deleted players.
    isDeleted: isDeleted === true,
    level,
    name,
    rankingPlacements: {
      hour: readList(placements?.hour, isPlacementCount),
      round: readList(placements?.round, isPlacementCount),
      season: readList(placements?.season, isPlacementCount),
    },
    seasonPlacements: readList(seasonPlacements, isSeasonPlacement),
    stats,
    transfers: readList(transfers, isTransfer),
  };
}

export function createPublicProfileApi(client: ApiClient) {
  return {
    /** `null` when the player does not exist. Does not ask for a session. */
    async getPublicProfile(playerId: string, signal?: AbortSignal): Promise<PublicPlayerProfile | null> {
      let response: unknown;

      try {
        response = await client.get<unknown>(`/players/${encodeURIComponent(playerId)}/profile`, { signal });
      } catch (error) {
        // 400: the id in the address of the screen is not the id of a player.
        if (error instanceof ApiError && (error.status === 400 || error.status === 404)) {
          return null;
        }

        throw error;
      }

      return readProfile(response);
    },
  };
}

export const publicProfileApi = createPublicProfileApi(apiClient);
