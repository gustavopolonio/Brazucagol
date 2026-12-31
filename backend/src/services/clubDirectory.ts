import { db } from "@/lib/drizzle";
import { getClubVipsCount } from "@/repositories/clubItemsRepository";
import {
  countActiveClubMembers,
  getClubMembershipByPlayerAndClub,
  listActiveClubMemberPlayersByRoles,
  type ClubMemberPlayerRow,
  type ClubRoleValue,
} from "@/repositories/clubMembersRepository";
import {
  countActiveClubs,
  getClubCoinsById,
  getClubSummaryById,
  listActiveClubSummaries,
} from "@/repositories/clubRepository";
import { listClubDivisionsInSeason } from "@/repositories/leagueRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { getCurrentSeason } from "@/repositories/seasonRepository";
import { readClubKit } from "@/utils/clubKit";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

type ClubDivision = { number: number; name: string };

async function getCurrentDivisionByClubId(clubIds: string[]): Promise<Map<string, ClubDivision>> {
  const currentSeason = await getCurrentSeason({ db, now: new Date() });

  if (!currentSeason || clubIds.length === 0) {
    return new Map();
  }

  const clubDivisions = await listClubDivisionsInSeason({ seasonId: currentSeason.id, clubIds });

  return new Map(
    clubDivisions.map((division) => [
      division.clubId,
      { number: division.divisionNumber, name: division.name },
    ])
  );
}

interface GetClubsPageParams extends Pagination {
  search: string | undefined;
}

export async function getClubsPage({ search, page, limit }: GetClubsPageParams) {
  const [clubs, total] = await Promise.all([
    listActiveClubSummaries({ search, limit, offset: getPaginationOffset({ page, limit }) }),
    countActiveClubs(search),
  ]);
  const divisionByClubId = await getCurrentDivisionByClubId(clubs.map((club) => club.id));

  return {
    clubs: clubs.map((club) => ({
      ...club,
      kit: readClubKit(club.kit),
      division: divisionByClubId.get(club.id) ?? null,
    })),
    page,
    limit,
    total,
  };
}

interface GetClubResourcesForUserParams {
  clubId: string;
  userId: string | null;
}

// Coins and VIPs of the club, or null when the user is not an active member of it.
async function getClubResourcesForUser({ clubId, userId }: GetClubResourcesForUserParams) {
  const player = userId ? await getPlayerIdByUserId({ db, userId }) : null;

  if (!player) {
    return null;
  }

  const membership = await getClubMembershipByPlayerAndClub({ db, playerId: player.id, clubId });

  if (!membership) {
    return null;
  }

  const [club, vipsCount] = await Promise.all([
    getClubCoinsById(clubId),
    getClubVipsCount({ db, clubId, now: new Date() }),
  ]);

  return club ? { coins: club.coins, vipsCount } : null;
}

function findLeader(leaders: ClubMemberPlayerRow[], role: ClubRoleValue) {
  return leaders.find((leader) => leader.role === role)?.player ?? null;
}

interface GetClubDetailsParams {
  clubId: string;
  // Null for visitors without a session.
  userId: string | null;
}

export async function getClubDetails({ clubId, userId }: GetClubDetailsParams) {
  const club = await getClubSummaryById(clubId);

  if (!club) {
    return null;
  }

  const [divisionByClubId, membersCount, leaders, resources] = await Promise.all([
    getCurrentDivisionByClubId([clubId]),
    countActiveClubMembers({ db, clubId }),
    listActiveClubMemberPlayersByRoles({ db, clubId, roles: ["president", "vice_president"] }),
    getClubResourcesForUser({ clubId, userId }),
  ]);

  return {
    ...club,
    kit: readClubKit(club.kit),
    division: divisionByClubId.get(clubId) ?? null,
    membersCount,
    president: findLeader(leaders, "president"),
    vicePresident: findLeader(leaders, "vice_president"),
    resources,
  };
}
