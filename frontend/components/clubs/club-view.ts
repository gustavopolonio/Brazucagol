import type { RoundClub, RoundMatch } from "@/components/rounds/rounds-data";
import type { ClubDetails, ClubMember } from "@/lib/clubs-api";
import type { DivisionStandings, Standing } from "@/lib/competitions-api";
import type { Level } from "@/lib/game-data-api";
import type { ClubRole } from "@/lib/transfer-api";

import { getImageUrl } from "../../lib/image-url.ts";

const RECENT_RESULTS_COUNT = 5;

export const ROLES_BY_IMPORTANCE: ClubRole[] = ["president", "vice_president", "director", "captain", "player"];

const CLUB_LEADER_ROLES: ClubRole[] = ["president", "vice_president"];

/** The roles that the API lets see the items of the club. */
const CLUB_MANAGEMENT_ROLES: ClubRole[] = ["president", "vice_president", "director"];

/** The id of the club panel, to open it without the top of the page before it. */
export const CLUB_PANEL_ID = "clube";

export type ClubSummary = {
  /** Only the ones that can be read, from the primary to the secondary. */
  colors: string[];
  /** In the current season. `null` when the club is not in its league. */
  division: ClubDetails["division"];
  id: string;
  imageUrl?: string;
  membersCount: number;
  name: string;
  region: string | null;
  /** `null` when the logged in player is not a member of the club. */
  resources: ClubDetails["resources"];
  /** Only in the mock data: the clubs of the API have no short name. */
  shortName?: string;
  stadium: string | null;
};

export type ClubMemberRow = {
  id: string;
  levelIconUrl?: string;
  /** `null` when it is not known. */
  levelNumber: number | null;
  name: string;
  role: ClubRole;
};

export type ClubResult = {
  competitionName: string;
  date: Date;
  goalsAgainst: number;
  goalsFor: number;
  id: string;
  isAtHome: boolean;
  /** A cup match that ends in a draw is decided by a coin flip. */
  isDecidedByCoinFlip: boolean;
  opponent: RoundClub;
  /** `null` while the match is in progress. */
  outcome: "defeat" | "draw" | "win" | null;
  stageLabel: string;
};

export type ClubStanding = Pick<Standing, "defeats" | "draws" | "points" | "position" | "wins"> & {
  divisionName: string;
};

export type ClubSeason = {
  results: ClubResult[];
  seasonName: string;
  /** `null` when the club is not in the league of the season. */
  standing: ClubStanding | null;
};

export function getClubHref(clubId: string): string {
  return `/clubes/${encodeURIComponent(clubId)}#${CLUB_PANEL_ID}`;
}

/** Only colors like `#1a2b3c`, because in a style other texts can do more than give a color. */
export function isColor(value: string): boolean {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
}

export function toClubSummary(club: ClubDetails): ClubSummary {
  const { division, id, logoUrl, membersCount, name, primaryColor, region, resources, secondaryColor, stadium } = club;

  return {
    colors: [primaryColor, secondaryColor].filter(isColor),
    division,
    id,
    imageUrl: getImageUrl(logoUrl),
    membersCount,
    name,
    region,
    resources,
    stadium,
  };
}

/** The club has the icon of the level of each member, but not the number: the levels of the game tell it. */
export function toClubMemberRows(members: ClubMember[], levels: Level[]): ClubMemberRow[] {
  function findLevelNumber(levelIconUrl: string | null): number | null {
    const levelsWithIcon = levels.filter((level) => level.iconUrl === levelIconUrl);

    // More than one level can have the same icon, and then the number is not known.
    return levelsWithIcon.length === 1 ? levelsWithIcon[0].id : null;
  }

  return members
    .map(({ id, levelIconUrl, name, role }) => ({
      id,
      levelIconUrl: getImageUrl(levelIconUrl),
      levelNumber: findLevelNumber(levelIconUrl),
      name,
      role,
    }))
    .sort(
      (firstMember, secondMember) =>
        ROLES_BY_IMPORTANCE.indexOf(firstMember.role) - ROLES_BY_IMPORTANCE.indexOf(secondMember.role),
    );
}

export function canSeeClubItems(role: string | null): boolean {
  return CLUB_MANAGEMENT_ROLES.some((managementRole) => managementRole === role);
}

/** The president and the vice-president. */
export function isClubLeader(role: string | null): boolean {
  return CLUB_LEADER_ROLES.some((leaderRole) => leaderRole === role);
}

/** The match in progress, if there is one, and the latest finished ones. */
export function toClubResults(matches: RoundMatch[], clubId: string): ClubResult[] {
  return matches
    .filter(
      ({ awayClub, homeClub, status }) => status !== "scheduled" && (homeClub.id === clubId || awayClub.id === clubId),
    )
    .sort((firstMatch, secondMatch) => secondMatch.kickoffAt.getTime() - firstMatch.kickoffAt.getTime())
    .slice(0, RECENT_RESULTS_COUNT)
    .map((match) => {
      const { awayClub, awayScore, competition, homeClub, homeScore, id, kickoffAt, winnerClubId } = match;
      const isAtHome = homeClub.id === clubId;
      const goalsFor = isAtHome ? homeScore : awayScore;
      const goalsAgainst = isAtHome ? awayScore : homeScore;

      return {
        competitionName: competition.name,
        date: kickoffAt,
        goalsAgainst,
        goalsFor,
        id,
        isAtHome,
        isDecidedByCoinFlip: winnerClubId !== undefined && goalsFor === goalsAgainst,
        opponent: isAtHome ? awayClub : homeClub,
        outcome: match.status === "live" ? null : getOutcome({ clubId, goalsAgainst, goalsFor, winnerClubId }),
        stageLabel: competition.stageLabel,
      };
    });
}

function getOutcome({
  clubId,
  goalsAgainst,
  goalsFor,
  winnerClubId,
}: {
  clubId: string;
  goalsAgainst: number;
  goalsFor: number;
  winnerClubId: string | undefined;
}): ClubResult["outcome"] {
  if (goalsFor !== goalsAgainst) {
    return goalsFor > goalsAgainst ? "win" : "defeat";
  }

  if (winnerClubId === undefined) {
    return "draw";
  }

  return winnerClubId === clubId ? "win" : "defeat";
}

export function findClubStanding(divisions: DivisionStandings[], clubId: string): ClubStanding | null {
  for (const { name, standings } of divisions) {
    const standing = standings.find((divisionStanding) => divisionStanding.clubId === clubId);

    if (standing) {
      const { defeats, draws, points, position, wins } = standing;

      return { defeats, divisionName: name, draws, points, position, wins };
    }
  }

  return null;
}
