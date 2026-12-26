import { db, type Transaction } from "@/lib/drizzle";
import {
  getClubMembershipByPlayerAndClub,
  listActiveClubMemberPlayerIds,
  lockActiveClubMembersByClubId,
  type ClubRoleValue,
} from "@/repositories/clubMembersRepository";
import { lockUnfinishedClubCupMatches } from "@/repositories/cupRepository";
import {
  getCupSquadGoalContext,
  getSquadCompetitionById,
  listCupSquadPlayers,
  replaceCupSquadPlayers,
  type CupSquadPlayerRow,
} from "@/repositories/cupSquadRepository";
import { type ScoringMatchRow } from "@/repositories/matchRepository";
import { assertClubMembershipAccess, getActorMembershipForClub } from "@/services/clubAccess";
import { COPA_BRAZUCA_NAME } from "@/services/cup";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

const SQUAD_CUP_NAMES: string[] = [COPA_BRAZUCA_NAME];
const CUP_SQUAD_MANAGER_ROLES: ClubRoleValue[] = ["president", "vice_president"];
const MAX_CUP_SQUAD_PLAYERS = 11;

// What happens to the goals of a club with an empty squad, which includes clubs that never picked
// one: false = they do not add to the club score, true = every goal does.
const EMPTY_SQUAD_ADDS_CLUB_GOALS = false;

export type ClubCupSquad = {
  clubId: string;
  competitionId: string;
  maxPlayers: number;
  players: CupSquadPlayerRow[];
};

interface AssertSquadCupProps {
  db: Transaction | DbClient;
  competitionId: string;
}

async function assertSquadCup({ db, competitionId }: AssertSquadCupProps): Promise<void> {
  const competition = await getSquadCompetitionById({ db, competitionId });

  if (!competition) {
    throw new Error("Competition not found.");
  }

  if (competition.type !== "cup" || !SQUAD_CUP_NAMES.includes(competition.name)) {
    throw new Error("Competition does not use squads.");
  }
}

interface GetClubCupSquadProps {
  userId: string;
  clubId: string;
  competitionId: string;
}

export async function getClubCupSquad({
  userId,
  clubId,
  competitionId,
}: GetClubCupSquadProps): Promise<ClubCupSquad> {
  await assertClubMembershipAccess({ userId, clubId });
  await assertSquadCup({ db, competitionId });

  return {
    clubId,
    competitionId,
    maxPlayers: MAX_CUP_SQUAD_PLAYERS,
    players: await listCupSquadPlayers({ db, competitionId, clubId }),
  };
}

interface SetClubCupSquadProps {
  userId: string;
  clubId: string;
  competitionId: string;
  playerIds: string[];
}

export async function setClubCupSquad({
  userId,
  clubId,
  competitionId,
  playerIds,
}: SetClubCupSquadProps): Promise<ClubCupSquad> {
  const { playerId: actorPlayerId } = await getActorMembershipForClub({ userId, clubId });

  return db.transaction(async (transaction) => {
    // An empty squad has no rows to lock, so the member rows are locked instead (the actor always has
    // one). It makes concurrent changes of the squad, of roles and of members wait for each other.
    await lockActiveClubMembersByClubId({ db: transaction, clubId });

    const actorMembership = await getClubMembershipByPlayerAndClub({
      db: transaction,
      playerId: actorPlayerId,
      clubId,
    });

    if (!actorMembership) {
      throw new Error("Actor player does not belong to this club.");
    }

    if (!CUP_SQUAD_MANAGER_ROLES.includes(actorMembership.role)) {
      throw new Error("Actor does not have permission to manage the cup squad.");
    }

    await assertSquadCup({ db: transaction, competitionId });

    if (playerIds.length > MAX_CUP_SQUAD_PLAYERS) {
      throw new Error("Cup squad has too many players.");
    }

    if (new Set(playerIds).size !== playerIds.length) {
      throw new Error("Cup squad has duplicate players.");
    }

    const memberPlayerIds = await listActiveClubMemberPlayerIds({
      db: transaction,
      clubId,
      playerIds,
    });

    if (memberPlayerIds.length !== playerIds.length) {
      throw new Error("Cup squad has players that do not belong to this club.");
    }

    const unfinishedMatches = await lockUnfinishedClubCupMatches({
      db: transaction,
      competitionId,
      clubId,
    });

    if (unfinishedMatches.some((match) => match.status === "in_progress")) {
      throw new Error("Cup squad cannot be changed while the club is playing.");
    }

    await replaceCupSquadPlayers({ db: transaction, competitionId, clubId, playerIds });

    return {
      clubId,
      competitionId,
      maxPlayers: MAX_CUP_SQUAD_PLAYERS,
      players: await listCupSquadPlayers({ db: transaction, competitionId, clubId }),
    };
  });
}

interface DoesGoalCountForClubProps {
  db: Transaction;
  match: ScoringMatchRow; // Locked by the caller, so setClubCupSquad waits for the goal to commit
  clubId: string;
  playerId: string;
}

// A goal always counts for the player. In cups with squads it only adds to the club score when the
// player is in the squad.
export async function doesGoalCountForClub({
  db,
  match,
  clubId,
  playerId,
}: DoesGoalCountForClubProps): Promise<boolean> {
  if (match.type !== "cup" || !match.competitionId) {
    return true;
  }

  const goalContext = await getCupSquadGoalContext({
    db,
    competitionId: match.competitionId,
    clubId,
    playerId,
  });

  if (!goalContext || !SQUAD_CUP_NAMES.includes(goalContext.competitionName)) {
    return true;
  }

  if (goalContext.squadSize === 0) {
    return EMPTY_SQUAD_ADDS_CLUB_GOALS;
  }

  return goalContext.isPlayerInSquad;
}
