// Rows for the integration tests. The queries are here, not in `repositories`, because the application
// never uses them.
import "@/integrationTests/setup";
import crypto from "node:crypto";
import { and, eq, sum } from "drizzle-orm";
import { type StoredCupRules } from "@/config/cupRules";
import {
  clubItems,
  clubMembers,
  clubs,
  clubTransferProposals,
  competitions,
  cupRounds,
  leagueDivisions,
  leagueStandings,
  levels,
  matches,
  playerAchievements,
  playerItems,
  playerNotifications,
  playerRoundStats,
  players,
  playerTotalStats,
  rewardPayouts,
  seasons,
  sessions,
  storeItems,
  users,
  type NewClubMember,
  type NewMatch,
  type NewPlayer,
  type NewPlayerTotalStat,
} from "@/db/schema";
import { env } from "@/env";
import { db } from "@/lib/drizzle";
import { syncAchievements } from "@/services/achievements";

export const HOUR_IN_SECONDS = 60 * 60;
export const LEVEL_2_REQUIRED_GOALS = 50;
const REWARD_VIP_HOURS = [24, 12, 8, 6, 4, 3, 1, 0.5, 0.25];

export async function seedLookupTables(): Promise<void> {
  await db.insert(levels).values([
    { title: "Level 1", iconUrl: "level-1", requiredTotalGoals: 0 },
    { title: "Level 2", iconUrl: "level-2", requiredTotalGoals: LEVEL_2_REQUIRED_GOALS },
    { title: "Level 3", iconUrl: "level-3", requiredTotalGoals: 280 },
  ]);
  await db.insert(cupRounds).values([
    { stage: 0, totalClubs: 2, name: "Final", slug: "final" },
    { stage: 1, totalClubs: 4, name: "Semifinal", slug: "semifinal" },
  ]);
  await db.insert(storeItems).values([
    ...REWARD_VIP_HOURS.map((hours) => ({
      name: `VIP ${hours}h`,
      type: "vip" as const,
      durationSeconds: hours * HOUR_IN_SECONDS,
      pricingType: "real_money_only" as const,
      realMoneyPriceCents: 399,
    })),
    {
      name: "Transfer pass",
      type: "transfer_pass" as const,
      pricingType: "coins_and_real_money" as const,
      coinPriceCents: 35000,
      realMoneyPriceCents: 499,
    },
  ]);
  await syncAchievements();
}

export async function getVipItemId(durationSeconds: number): Promise<string> {
  const [vipItem] = await db
    .select({ id: storeItems.id })
    .from(storeItems)
    .where(and(eq(storeItems.type, "vip"), eq(storeItems.durationSeconds, durationSeconds)));
  return vipItem.id;
}

export async function getTransferPassItemId(): Promise<string> {
  const [transferPassItem] = await db
    .select({ id: storeItems.id })
    .from(storeItems)
    .where(eq(storeItems.type, "transfer_pass"));
  return transferPassItem.id;
}

export async function createClub(name: string): Promise<string> {
  const [club] = await db
    .insert(clubs)
    .values({ name, primaryColor: "#ffffff", secondaryColor: "#000000" })
    .returning({ id: clubs.id });
  return club.id;
}

type CreatePlayerProps = Partial<Pick<NewPlayer, "level" | "vipExpiresAt" | "deletedAt">> & {
  clubId?: string;
  role?: NewClubMember["role"];
  totalStats?: Partial<NewPlayerTotalStat>;
};

export async function createPlayer({
  clubId,
  role = "player",
  totalStats = {},
  ...player
}: CreatePlayerProps = {}): Promise<{ playerId: string; userId: string }> {
  const uniqueName = `player-${crypto.randomUUID()}`;
  const [{ userId }] = await db
    .insert(users)
    .values({ name: uniqueName, email: `${uniqueName}@throwaway.test`, hasPlayer: true })
    .returning({ userId: users.id });
  const [{ playerId }] = await db
    .insert(players)
    .values({ ...player, userId, name: uniqueName })
    .returning({ playerId: players.id });
  await db.insert(playerTotalStats).values({ ...totalStats, playerId });

  if (clubId) {
    await db.insert(clubMembers).values({ playerId, clubId, role });
  }

  return { playerId, userId };
}

// The same signed cookie that Better Auth sets after a login. The session lasts one hour.
export async function createSessionCookie(userId: string): Promise<string> {
  const token = crypto.randomUUID();
  await db
    .insert(sessions)
    .values({ userId, token, expiresAt: new Date(Date.now() + HOUR_IN_SECONDS * 1000) });
  const signature = crypto
    .createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(token)
    .digest("base64");

  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

interface CreateSeasonProps {
  startsAt: Date;
  endsAt: Date;
}

export async function createSeason({ startsAt, endsAt }: CreateSeasonProps): Promise<string> {
  const [season] = await db
    .insert(seasons)
    .values({ name: "Season", startsAt, endsAt })
    .returning({ id: seasons.id });
  return season.id;
}

interface CreateLeagueProps {
  seasonId: string;
  clubIds: string[];
}

export interface TestLeague {
  competitionId: string;
  divisionId: string;
}

// A league with only the first division
export async function createLeague({ seasonId, clubIds }: CreateLeagueProps): Promise<TestLeague> {
  const [competition] = await db
    .insert(competitions)
    .values({ seasonId, type: "league", name: "League" })
    .returning({ id: competitions.id });
  const [division] = await db
    .insert(leagueDivisions)
    .values({ competitionId: competition.id, divisionNumber: 1, name: "Série A" })
    .returning({ id: leagueDivisions.id });
  await db
    .insert(leagueStandings)
    .values(
      clubIds.map((clubId) => ({ competitionId: competition.id, divisionId: division.id, clubId }))
    );

  return { competitionId: competition.id, divisionId: division.id };
}

type CreateLeagueMatchProps = TestLeague &
  Pick<NewMatch, "clubHomeId" | "clubAwayId" | "date"> &
  Partial<Pick<NewMatch, "status" | "homeGoals" | "awayGoals" | "leagueRound">>;

export async function createLeagueMatch(match: CreateLeagueMatchProps): Promise<string> {
  const [createdMatch] = await db
    .insert(matches)
    .values({ status: "in_progress", leagueRound: 1, ...match, type: "league" })
    .returning({ id: matches.id });
  return createdMatch.id;
}

interface CreateCupProps {
  seasonId: string;
  name: string;
  cupRules?: StoredCupRules; // Without them, it is a cup from before the rules were stored
}

export async function createCup({ seasonId, name, cupRules }: CreateCupProps): Promise<string> {
  const [competition] = await db
    .insert(competitions)
    .values({ seasonId, type: "cup", name, cupRules })
    .returning({ id: competitions.id });
  return competition.id;
}

type CreateCupMatchProps = Omit<NewMatch, "type" | "cupRoundId"> & {
  roundSlug: "final" | "semifinal";
};

export async function createCupMatch({
  roundSlug,
  ...match
}: CreateCupMatchProps): Promise<string> {
  const [cupRound] = await db
    .select({ id: cupRounds.id })
    .from(cupRounds)
    .where(eq(cupRounds.slug, roundSlug));
  const [createdMatch] = await db
    .insert(matches)
    .values({ ...match, type: "cup", cupRoundId: cupRound.id })
    .returning({ id: matches.id });
  return createdMatch.id;
}

interface GivePlayerItemProps {
  playerId: string;
  itemId: string;
  quantity: number;
  expiresAt?: Date;
  expiresAfterSeasonId?: string;
}

export async function givePlayerItem(playerItem: GivePlayerItemProps): Promise<void> {
  await db.insert(playerItems).values(playerItem);
}

interface GiveClubItemProps {
  clubId: string;
  itemId: string;
  quantity: number;
  expiresAt?: Date;
  expiresAfterSeasonId?: string;
}

export async function giveClubItem(clubItem: GiveClubItemProps): Promise<void> {
  await db.insert(clubItems).values(clubItem);
}

export async function readPlayer(playerId: string) {
  const [player] = await db.select().from(players).where(eq(players.id, playerId));
  return player;
}

export async function readClubCoins(clubId: string): Promise<number> {
  const [club] = await db.select({ coins: clubs.coins }).from(clubs).where(eq(clubs.id, clubId));
  return club.coins;
}

export async function readMatch(matchId: string) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
  return match;
}

export async function readPlayerRoundStats(playerId: string) {
  return db.select().from(playerRoundStats).where(eq(playerRoundStats.playerId, playerId));
}

export async function readPlayerTotalStats(playerId: string) {
  const [totalStats] = await db
    .select()
    .from(playerTotalStats)
    .where(eq(playerTotalStats.playerId, playerId));
  return totalStats;
}

// Every lot, also the expired ones
export async function readPlayerItemQuantity(playerId: string, itemId: string): Promise<number> {
  const [{ quantity }] = await db
    .select({ quantity: sum(playerItems.quantity) })
    .from(playerItems)
    .where(and(eq(playerItems.playerId, playerId), eq(playerItems.itemId, itemId)));
  return Number(quantity);
}

// Every lot, also the expired ones
export async function readClubItemQuantity(clubId: string, itemId: string): Promise<number> {
  const [{ quantity }] = await db
    .select({ quantity: sum(clubItems.quantity) })
    .from(clubItems)
    .where(and(eq(clubItems.clubId, clubId), eq(clubItems.itemId, itemId)));
  return Number(quantity);
}

// How the lots of an owner expire, without the repeated ones
export async function readPlayerLotExpiries(playerId: string) {
  return db
    .selectDistinct({
      expiresAt: playerItems.expiresAt,
      expiresAfterSeasonId: playerItems.expiresAfterSeasonId,
    })
    .from(playerItems)
    .where(eq(playerItems.playerId, playerId));
}

export async function readClubLotExpiries(clubId: string) {
  return db
    .selectDistinct({
      expiresAt: clubItems.expiresAt,
      expiresAfterSeasonId: clubItems.expiresAfterSeasonId,
    })
    .from(clubItems)
    .where(eq(clubItems.clubId, clubId));
}

export async function readStandings(clubId: string) {
  const [standings] = await db
    .select()
    .from(leagueStandings)
    .where(eq(leagueStandings.clubId, clubId));
  return standings;
}

export async function readActiveMemberships(playerId: string) {
  const memberships = await db.select().from(clubMembers).where(eq(clubMembers.playerId, playerId));
  return memberships.filter((membership) => membership.leftAt === null);
}

export async function readTransferProposal(proposalId: string) {
  const [proposal] = await db
    .select()
    .from(clubTransferProposals)
    .where(eq(clubTransferProposals.id, proposalId));
  return proposal;
}

export async function readPayouts() {
  return db
    .select({ type: rewardPayouts.type, periodKey: rewardPayouts.periodKey })
    .from(rewardPayouts);
}

export async function readNotifications(playerId: string) {
  return db.select().from(playerNotifications).where(eq(playerNotifications.playerId, playerId));
}

export async function readAchievementCodes(playerId: string): Promise<string[]> {
  const unlockedAchievements = await db
    .select({ achievementCode: playerAchievements.achievementCode })
    .from(playerAchievements)
    .where(eq(playerAchievements.playerId, playerId));
  return unlockedAchievements.map((achievement) => achievement.achievementCode).sort();
}
