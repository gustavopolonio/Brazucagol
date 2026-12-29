import { db } from "@/lib/drizzle";
import { getPlayerClubMembership } from "@/repositories/clubMembersRepository";
import {
  getCurrentMatchByClubId,
  getSeasonRoundNumber,
  listCurrentRoundCompetitions,
} from "@/repositories/matchRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { getRoundEndDate } from "@/utils";

export async function getCurrentRound() {
  const roundCompetitions = await listCurrentRoundCompetitions({ db });

  if (roundCompetitions.length === 0) {
    return null;
  }

  // Every match of a round starts and finishes together, so any row describes the whole round.
  const { date, status, season } = roundCompetitions[0];

  return {
    number: await getSeasonRoundNumber({ db, seasonId: season.id, roundDate: date }),
    status,
    startsAt: date,
    endsAt: getRoundEndDate(date),
    season,
    competitions: roundCompetitions.map(({ competition, leagueRound, cupRound }) => ({
      ...competition,
      leagueRound,
      cupRound,
    })),
  };
}

interface GetLoggedPlayerCurrentMatchParams {
  userId: string;
}

export async function getLoggedPlayerCurrentMatch({ userId }: GetLoggedPlayerCurrentMatchParams) {
  const player = await getPlayerIdByUserId({ db, userId });

  if (!player) {
    throw new Error("Player not found.");
  }

  const membership = await getPlayerClubMembership({ db, playerId: player.id });

  if (!membership) {
    throw new Error("Player club not found.");
  }

  const match = await getCurrentMatchByClubId({ db, clubId: membership.clubId });

  if (!match) {
    throw new Error("No current or next match found.");
  }

  const { seasonId, date, leagueRound, cupRound, ...matchDetails } = match;

  return {
    ...matchDetails,
    playerClubSide: match.homeClub?.id === membership.clubId ? "home" : "away",
    round: {
      number: seasonId ? await getSeasonRoundNumber({ db, seasonId, roundDate: date }) : null,
      leagueRound,
      cupRound,
      startsAt: date,
      endsAt: getRoundEndDate(date),
    },
  };
}
