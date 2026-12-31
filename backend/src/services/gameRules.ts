import {
  LEAGUE_MATCH_DRAW_BONUS,
  LEAGUE_MATCH_WIN_BONUS,
  LEAGUE_PRIZES,
  PLACEMENT_PRIZE_VIP_DURATION_SECONDS,
} from "@/config/clubPrizes";
import { EMPTY_SQUAD_ADDS_CLUB_GOALS, getCupRules, MAX_CUP_SQUAD_PLAYERS } from "@/config/cupRules";
import { COIN_REWARD_BY_ACTION } from "@/config/goals";
import { CLUBS_MOVED_PER_BOUNDARY, CLUBS_PER_DIVISION } from "@/config/league";
import {
  HOUR_LEADERBOARD_REWARDS,
  ROUND_LEADERBOARD_REWARDS,
  SEASON_LEADERBOARD_REWARDS,
  SEASON_RECORD_REWARD_BY_TYPE,
  type PlayerPrize,
  type PlayerPrizeByPlacement,
} from "@/config/playerPrizes";
import {
  INITIAL_TRANSFER_PASS_QUANTITY,
  TRANSFER_PROPOSAL_LIFETIME_SECONDS,
} from "@/config/transfers";
import { MAX_ACTIVE_VIP_SECONDS, PLAYER_PRIZE_VIP_LIFETIME_SECONDS } from "@/config/vip";
import { seasonRecordTypeEnum, type SeasonRecordType } from "@/db/schema";
import { env } from "@/env";
import { db } from "@/lib/drizzle";
import {
  getCurrentSeason,
  getSeasonCompetitionsBySeasonId,
  type SeasonCompetitionRow,
} from "@/repositories/seasonRepository";
import { listStoreItemTypesAndDurations } from "@/repositories/storeItemsRepository";
import { type ItemLotExpiryType } from "@/services/itemLots";
import { buildLeagueDivisionName, LEAGUE_DIVISION_LETTERS } from "@/services/league";
import { ROUND_DURATION_SECONDS, ROUND_START_HOUR_LOCAL, ROUND_TIME_ZONE } from "@/utils";

interface Prize {
  coins: number;
  vipQuantity: number;
  vipDurationSeconds: number;
}

type PlacementPrize = Prize & { placement: number };

interface VipExpiry {
  expiryType: ItemLotExpiryType;
  lifetimeSeconds: number | null; // Only with "fixed_date"
}

function toPrize({ coinReward, vipQuantity, vipDurationSeconds }: PlayerPrize): Prize {
  return { coins: coinReward, vipQuantity, vipDurationSeconds };
}

function toRankingPrizes(prizeByPlacement: PlayerPrizeByPlacement): PlacementPrize[] {
  return Object.entries(prizeByPlacement).map(([placement, prize]) => ({
    placement: Number(placement),
    ...toPrize(prize),
  }));
}

function buildSeasonRecordPrizes(): Array<Prize & { type: SeasonRecordType }> {
  return seasonRecordTypeEnum.enumValues.map((type) => ({
    type,
    ...toPrize(SEASON_RECORD_REWARD_BY_TYPE[type]),
  }));
}

function buildLeagueDivisions() {
  return LEAGUE_DIVISION_LETTERS.map((letter, index) => {
    const number = index + 1;
    const prizes: PlacementPrize[] = Object.entries(LEAGUE_PRIZES[number] ?? {}).map(
      ([placement, prize]) => ({
        placement: Number(placement),
        ...prize,
        vipDurationSeconds: PLACEMENT_PRIZE_VIP_DURATION_SECONDS,
      })
    );

    return { number, name: buildLeagueDivisionName(letter), prizes };
  });
}

// The rules that are stored with the cup, which are the ones that pay it
function buildCup({ id, name, cupRules }: SeasonCompetitionRow) {
  const { prizes, usesSquads } = getCupRules({ cupName: name, cupRules });
  const placementPrizes: PlacementPrize[] = prizes.map((prize, index) => ({
    placement: index + 1,
    coins: prize.coins,
    vipQuantity: prize.vipQuantity,
    vipDurationSeconds: PLACEMENT_PRIZE_VIP_DURATION_SECONDS,
  }));

  return { id, name, usesSquads, prizes: placementPrizes };
}

async function getCurrentSeasonCups() {
  const currentSeason = await getCurrentSeason({ db, now: new Date() });

  if (!currentSeason) {
    return null;
  }

  const competitions = await getSeasonCompetitionsBySeasonId({ db, seasonId: currentSeason.id });

  return {
    id: currentSeason.id,
    name: currentSeason.name,
    cups: competitions.filter((competition) => competition.type === "cup").map(buildCup),
  };
}

async function listVipDurationsSeconds(): Promise<number[]> {
  const storeItems = await listStoreItemTypesAndDurations({ db });
  const durations = storeItems.flatMap(({ type, durationSeconds }) =>
    type === "vip" && durationSeconds !== null ? [durationSeconds] : []
  );

  return [...new Set(durations)].sort((duration, otherDuration) => duration - otherDuration);
}

// The rules and the prizes as the game applies them. Public: only what any visitor can see. Never write a
// number here: read the same constant, or the same row, as the code that applies the rule.
export async function getGameRules() {
  const [currentSeason, vipDurationsSeconds] = await Promise.all([
    getCurrentSeasonCups(),
    listVipDurationsSeconds(),
  ]);
  // The types are set where the VIPs are given: itemLots.ts, clubPrizesService.ts and the purchases.
  // gameRules.integration.ts compares them with the VIPs that are really paid.
  const vipExpiry: Record<"playerPrizes" | "clubPrizes" | "purchases", VipExpiry> = {
    playerPrizes: { expiryType: "fixed_date", lifetimeSeconds: PLAYER_PRIZE_VIP_LIFETIME_SECONDS },
    clubPrizes: { expiryType: "end_of_next_season", lifetimeSeconds: null },
    purchases: { expiryType: "never", lifetimeSeconds: null },
  };

  return {
    actions: {
      cooldownSeconds: {
        standard: env.COOLDOWN_STANDARD_SECONDS,
        vip: env.COOLDOWN_VIP_SECONDS,
      },
      goalCoins: COIN_REWARD_BY_ACTION,
    },
    vip: {
      maxActiveSeconds: MAX_ACTIVE_VIP_SECONDS,
      durationsSeconds: vipDurationsSeconds,
      expiry: vipExpiry,
    },
    transfers: {
      initialPassQuantity: INITIAL_TRANSFER_PASS_QUANTITY,
      proposalLifetimeSeconds: TRANSFER_PROPOSAL_LIFETIME_SECONDS,
    },
    rounds: {
      startHour: ROUND_START_HOUR_LOCAL,
      timeZone: ROUND_TIME_ZONE,
      durationSeconds: ROUND_DURATION_SECONDS,
    },
    rankings: {
      hour: toRankingPrizes(HOUR_LEADERBOARD_REWARDS),
      round: toRankingPrizes(ROUND_LEADERBOARD_REWARDS),
      season: toRankingPrizes(SEASON_LEADERBOARD_REWARDS),
    },
    seasonRecords: buildSeasonRecordPrizes(),
    league: {
      clubsPerDivision: CLUBS_PER_DIVISION,
      clubsMovedPerBoundary: CLUBS_MOVED_PER_BOUNDARY,
      divisions: buildLeagueDivisions(),
      winBonus: LEAGUE_MATCH_WIN_BONUS,
      drawBonus: LEAGUE_MATCH_DRAW_BONUS,
    },
    cupSquads: {
      maxPlayers: MAX_CUP_SQUAD_PLAYERS,
      emptySquadAddsClubGoals: EMPTY_SQUAD_ADDS_CLUB_GOALS,
    },
    currentSeason,
  };
}
