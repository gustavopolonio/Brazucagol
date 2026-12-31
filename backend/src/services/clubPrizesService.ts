import { type RewardPayoutType } from "@/db/schema";
import {
  LEAGUE_MATCH_DRAW_BONUS,
  LEAGUE_MATCH_WIN_BONUS,
  LEAGUE_PRIZES,
  PLACEMENT_PRIZE_VIP_DURATION_SECONDS,
  type ClubPrize,
} from "@/config/clubPrizes";
import { getCupRules } from "@/config/cupRules";
import { db, type Transaction } from "@/lib/drizzle";
import { upsertClubItemQuantityIncrease } from "@/repositories/clubItemsRepository";
import { listActiveClubMembersByRoles } from "@/repositories/clubMembersRepository";
import { incrementClubCoins } from "@/repositories/clubRepository";
import {
  getStoredCupRulesForPayout,
  listFinishedCups,
  type FinishedCupRow,
} from "@/repositories/cupRepository";
import { listLeagueFinalStandings } from "@/repositories/leagueStandingsRepository";
import { type FinalizableMatch } from "@/repositories/matchFinalizationRepository";
import { hasRewardPayout, tryCreateRewardPayout } from "@/repositories/rewardPayoutsRepository";
import {
  getSeasonCompetitionsBySeasonId,
  getSeasonIdByCompetitionId,
} from "@/repositories/seasonRepository";
import { getStoreItemByTypeAndDurationSeconds } from "@/repositories/storeItemsRepository";
import { CLUB_VIP_MANAGER_ROLES } from "@/services/clubEconomy";
import { toItemLot } from "@/services/itemLots";
import { createAndDeliverNotificationsBestEffort } from "@/services/notification";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

type ClubPrizeType = Extract<RewardPayoutType, "league_prize" | "cup_prize" | "league_match_bonus">;

interface ClubPrizePayout {
  type: ClubPrizeType;
  periodKey: string;
  clubId: string;
  seasonId: string; // The season of the prize. Its VIPs expire at the end of the next one.
  prize: ClubPrize;
  // What the prize is for, added to the notification of the club leaders
  context: Record<string, unknown>;
}

export interface PaidClubPrize extends ClubPrizePayout {
  vipItemId: string;
}

const NOTIFICATION_MESSAGES: Record<ClubPrizeType, string> = {
  league_prize: "Your club received a league prize.",
  cup_prize: "Your club received a cup prize.",
  league_match_bonus: "Your club received a league match bonus.",
};

interface PayClubPrizeProps {
  db: Transaction;
  payout: ClubPrizePayout;
}

// Returns null when nothing was credited: the prize was already paid or the club was deleted.
async function payClubPrize({ db, payout }: PayClubPrizeProps): Promise<PaidClubPrize | null> {
  const { type, periodKey, clubId, seasonId, prize } = payout;
  const isPayoutCreated = await tryCreateRewardPayout({ db, type, periodKey });

  if (!isPayoutCreated) {
    return null;
  }

  const vipItem = await getStoreItemByTypeAndDurationSeconds({
    db,
    itemType: "vip",
    durationSeconds: prize.vipDurationSeconds,
  });

  if (!vipItem) {
    throw new Error(
      `VIP item with ${prize.vipDurationSeconds} seconds not found. Run the store items seed.`
    );
  }

  const updatedClubCoins = await incrementClubCoins({ db, clubId, amount: prize.coins });

  if (!updatedClubCoins) {
    console.warn(
      `[club_prize] skipped deleted club type=${type} periodKey=${periodKey} clubId=${clubId}`
    );
    return null;
  }

  await upsertClubItemQuantityIncrease({
    db,
    clubId,
    itemId: vipItem.id,
    quantityToIncrease: prize.vipQuantity,
    expiry: { expiresAt: null, expiresAfterSeasonId: seasonId },
  });

  return { ...payout, vipItemId: vipItem.id };
}

// Call it after the payment is committed: failures are only logged.
export async function notifyClubLeadersOfPrizes(paidPrizes: PaidClubPrize[]): Promise<void> {
  if (paidPrizes.length === 0) {
    return;
  }

  try {
    const clubLeaders = await listActiveClubMembersByRoles({
      db,
      clubIds: paidPrizes.map((paidPrize) => paidPrize.clubId),
      roles: CLUB_VIP_MANAGER_ROLES,
    });

    await createAndDeliverNotificationsBestEffort(
      paidPrizes.flatMap(({ type, clubId, seasonId, prize, context, vipItemId }) =>
        clubLeaders
          .filter((clubLeader) => clubLeader.clubId === clubId)
          .map((clubLeader) => ({
            playerId: clubLeader.playerId,
            type: "system" as const,
            payload: {
              message: NOTIFICATION_MESSAGES[type],
              reason: type,
              clubId,
              ...context,
              coinReward: prize.coins,
              itemId: vipItemId,
              vipDurationSeconds: prize.vipDurationSeconds,
              vipQuantity: prize.vipQuantity,
              lots: [
                toItemLot({
                  quantity: prize.vipQuantity,
                  expiresAt: null,
                  expiresAfterSeasonId: seasonId,
                }),
              ],
            },
          }))
      )
    );
  } catch (error) {
    console.error("[club_prize] failed to notify club leaders", error);
  }
}

// One transaction per prize, so each one locks a single club. If one fails, the others stay paid and
// the next run pays only what is missing.
async function payClubPrizes(
  payPrizes: Array<(transaction: Transaction) => Promise<PaidClubPrize | null>>
): Promise<PaidClubPrize[]> {
  const paidPrizes: PaidClubPrize[] = [];

  try {
    for (const payPrize of payPrizes) {
      const paidPrize = await db.transaction(payPrize);

      if (paidPrize) {
        paidPrizes.push(paidPrize);
      }
    }
  } finally {
    await notifyClubLeadersOfPrizes(paidPrizes);
  }

  return paidPrizes;
}

interface ListLeaguePrizePayoutsProps {
  db: Transaction | DbClient;
  seasonId: string;
}

// Reads the current standings: only final once every match of the season is finished.
async function listLeaguePrizePayouts({
  db,
  seasonId,
}: ListLeaguePrizePayoutsProps): Promise<ClubPrizePayout[]> {
  const seasonCompetitions = await getSeasonCompetitionsBySeasonId({ db, seasonId });
  const payouts: ClubPrizePayout[] = [];

  for (const league of seasonCompetitions.filter((competition) => competition.type === "league")) {
    const finalStandings = await listLeagueFinalStandings({ db, competitionId: league.id });

    for (const [divisionKey, prizeByPlacement] of Object.entries(LEAGUE_PRIZES)) {
      const divisionNumber = Number(divisionKey);
      const divisionStandings = finalStandings.filter(
        (standing) => standing.divisionNumber === divisionNumber
      );

      divisionStandings.forEach((standing, index) => {
        const placement = index + 1;
        const prize = prizeByPlacement[placement];

        if (!prize) {
          return;
        }

        payouts.push({
          type: "league_prize",
          periodKey: `${league.id}:${divisionNumber}:${placement}`,
          clubId: standing.clubId,
          seasonId,
          prize: { ...prize, vipDurationSeconds: PLACEMENT_PRIZE_VIP_DURATION_SECONDS },
          context: { seasonId, competitionId: league.id, divisionNumber, placement },
        });
      });
    }
  }

  return payouts;
}

// Champion, finalist and, when the cup has a third-place match, its winner
function listCupPodiumClubIds({
  clubHomeId,
  clubAwayId,
  winnerClubId,
  thirdPlaceClubId,
}: FinishedCupRow): string[] {
  const finalistClubId = winnerClubId === clubHomeId ? clubAwayId : clubHomeId;

  return [winnerClubId, finalistClubId, ...(thirdPlaceClubId ? [thirdPlaceClubId] : [])];
}

function buildCupPrizePayouts(finishedCup: FinishedCupRow): ClubPrizePayout[] {
  const { competitionId, seasonId, cupName } = finishedCup;
  const { prizes } = getCupRules(finishedCup);

  // The cup can have fewer prizes than placements.
  return listCupPodiumClubIds(finishedCup)
    .slice(0, prizes.length)
    .map((clubId, index) => {
      const placement = index + 1;

      return {
        type: "cup_prize",
        periodKey: `${competitionId}:${placement}`,
        clubId,
        seasonId,
        prize: {
          ...prizes[index],
          vipDurationSeconds: PLACEMENT_PRIZE_VIP_DURATION_SECONDS,
        },
        context: { competitionId, cupName, placement },
      };
    });
}

interface PayCupPrizeProps {
  db: Transaction;
  finishedCup: FinishedCupRow;
  podiumIndex: number;
}

// The admin can edit the prizes until the first one is paid, also after finishedCup was read. So the
// rules are read again here, with a lock that makes an edit wait for this payment and then be refused.
async function payCupPrize({
  db,
  finishedCup,
  podiumIndex,
}: PayCupPrizeProps): Promise<PaidClubPrize | null> {
  const cupRules = await getStoredCupRulesForPayout({ db, cupId: finishedCup.competitionId });
  const payout = buildCupPrizePayouts({ ...finishedCup, cupRules })[podiumIndex];

  return payout ? payClubPrize({ db, payout }) : null;
}

export interface ProcessClubPrizesResult {
  paidPrizesCount: number;
  // False when there was nothing to pay, so no reward_payouts row exists.
  isPaid: boolean;
}

// Only call it for ended seasons with every match finished.
export async function processLeaguePrizes(seasonId: string): Promise<ProcessClubPrizesResult> {
  const payouts = await listLeaguePrizePayouts({ db, seasonId });
  const paidPrizes = await payClubPrizes(
    payouts.map((payout) => (transaction) => payClubPrize({ db: transaction, payout }))
  );

  console.log(
    `[club_prize] processed league seasonId=${seasonId} paidPrizesCount=${paidPrizes.length}`
  );

  return { paidPrizesCount: paidPrizes.length, isPaid: payouts.length > 0 };
}

export async function processCupPrizes(
  finishedCup: FinishedCupRow
): Promise<ProcessClubPrizesResult> {
  // The admin can still add prizes to a finished cup that has none, so it is never done.
  if (buildCupPrizePayouts(finishedCup).length === 0) {
    return { paidPrizesCount: 0, isPaid: false };
  }

  const paidPrizes = await payClubPrizes(
    listCupPodiumClubIds(finishedCup).map(
      (_, podiumIndex) => (transaction) =>
        payCupPrize({ db: transaction, finishedCup, podiumIndex })
    )
  );

  console.log(
    `[club_prize] processed cup competitionId=${finishedCup.competitionId} paidPrizesCount=${paidPrizes.length}`
  );

  // False if an edit took every prize away before the first one was paid.
  const isPaid = await hasRewardPayout({
    db,
    type: "cup_prize",
    periodKey: `${finishedCup.competitionId}:1`,
  });

  return { paidPrizesCount: paidPrizes.length, isPaid };
}

interface AreSeasonClubPrizesPaidProps {
  db: Transaction;
  seasonId: string;
}

// Only meaningful when every match of the season is finished.
export async function areSeasonClubPrizesPaid({
  db,
  seasonId,
}: AreSeasonClubPrizesPaidProps): Promise<boolean> {
  const finishedCups = await listFinishedCups({ db, seasonId });
  const payouts = [
    ...(await listLeaguePrizePayouts({ db, seasonId })),
    ...finishedCups.flatMap(buildCupPrizePayouts),
  ];

  for (const { type, periodKey } of payouts) {
    if (!(await hasRewardPayout({ db, type, periodKey }))) {
      return false;
    }
  }

  return true;
}

interface PayLeagueMatchBonusesProps {
  db: Transaction;
  match: FinalizableMatch;
  winnerClubId: string | null; // null for a draw
}

// Runs in the transaction that finishes the match, so the bonus is paid if and only if the match is
// finished. The caller notifies the club leaders after the commit.
export async function payLeagueMatchBonuses({
  db,
  match,
  winnerClubId,
}: PayLeagueMatchBonusesProps): Promise<PaidClubPrize[]> {
  const clubIds = winnerClubId ? [winnerClubId] : [match.clubHomeId, match.clubAwayId];
  const prize = winnerClubId ? LEAGUE_MATCH_WIN_BONUS : LEAGUE_MATCH_DRAW_BONUS;
  const seasonId = await getSeasonIdByCompetitionId({ db, competitionId: match.competitionId });
  const paidPrizes: PaidClubPrize[] = [];

  for (const clubId of clubIds) {
    const paidPrize = await payClubPrize({
      db,
      payout: {
        type: "league_match_bonus",
        periodKey: `${match.id}:${clubId}`,
        clubId,
        seasonId,
        prize,
        context: { matchId: match.id, matchResult: winnerClubId ? "win" : "draw" },
      },
    });

    if (paidPrize) {
      paidPrizes.push(paidPrize);
    }
  }

  return paidPrizes;
}
