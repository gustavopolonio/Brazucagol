import { apiClient, type createApiClient } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";
import { EXPIRY_TYPES, type ItemLot } from "./item-lots.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

const SEASON_RECORD_TYPES = ["hour_goals", "round_goals"] as const;

export type Prize = { coins: number; vipDurationSeconds: number; vipQuantity: number };

export type PlacementPrize = Prize & { placement: number };

export type SeasonRecordPrize = Prize & { type: (typeof SEASON_RECORD_TYPES)[number] };

export type LeagueDivisionPrizes = { name: string; number: number; prizes: PlacementPrize[] };

/** One cup of the current season, with the rules that the admin gave it. */
export type CupPrizes = {
  id: string;
  name: string;
  /** Empty when the cup pays nothing. */
  prizes: PlacementPrize[];
  /** Only the goals of the players picked by each club add to its score. */
  usesSquads: boolean;
};

/** How long a VIP that was not used yet can wait. `lifetimeSeconds` is only set with "fixed_date". */
export type VipExpiry = Pick<ItemLot, "expiryType"> & { lifetimeSeconds: number | null };

/** `GET /game-rules`: the rules and the prizes as the server applies them. */
export type GameRules = {
  actions: {
    cooldownSeconds: { standard: number; vip: number };
    goalCoins: { free_kick: number; penalty: number; trail: number };
  };
  cupSquads: { emptySquadAddsClubGoals: boolean; maxPlayers: number };
  /** The season being played or, between two seasons, the next one or the last one. `null` when there is none. */
  currentSeason: { cups: CupPrizes[]; id: string; name: string } | null;
  league: {
    clubsMovedPerBoundary: number;
    clubsPerDivision: number;
    /** The best division first. */
    divisions: LeagueDivisionPrizes[];
    drawBonus: Prize;
    winBonus: Prize;
  };
  rankings: { hour: PlacementPrize[]; round: PlacementPrize[]; season: PlacementPrize[] };
  rounds: { durationSeconds: number; startHour: number };
  seasonRecords: SeasonRecordPrize[];
  transfers: { initialPassQuantity: number; proposalLifetimeSeconds: number };
  vip: {
    /** Of every VIP of the game, the shortest one first. */
    durationsSeconds: number[];
    expiry: { clubPrizes: VipExpiry; playerPrizes: VipExpiry; purchases: VipExpiry };
    maxActiveSeconds: number;
  };
};

function areCounts(...values: unknown[]): boolean {
  return values.every((value) => Number.isInteger(value) && Number(value) >= 0);
}

function isListOf(list: unknown, isEntry: (value: unknown) => boolean): boolean {
  return Array.isArray(list) && list.every(isEntry);
}

function isPrize(value: unknown): boolean {
  const prize = value as Unverified<Prize>;

  return areCounts(prize?.coins, prize?.vipDurationSeconds, prize?.vipQuantity);
}

function isPlacementPrize(value: unknown): boolean {
  return isPrize(value) && areCounts((value as Unverified<PlacementPrize>)?.placement);
}

function isSeasonRecordPrize(value: unknown): boolean {
  const type = (value as Unverified<SeasonRecordPrize>)?.type;

  return isPrize(value) && SEASON_RECORD_TYPES.some((recordType) => recordType === type);
}

function isDivision(value: unknown): boolean {
  const division = value as Unverified<LeagueDivisionPrizes>;

  return (
    typeof division?.name === "string" &&
    areCounts(division.number) &&
    isListOf(division.prizes, isPlacementPrize)
  );
}

function isCup(value: unknown): boolean {
  const cup = value as Unverified<CupPrizes>;

  return (
    typeof cup?.id === "string" &&
    typeof cup.name === "string" &&
    typeof cup.usesSquads === "boolean" &&
    isListOf(cup.prizes, isPlacementPrize)
  );
}

function isCurrentSeason(value: unknown): boolean {
  const season = value as Unverified<NonNullable<GameRules["currentSeason"]>>;

  return (
    value === null ||
    (typeof season?.id === "string" && typeof season.name === "string" && isListOf(season.cups, isCup))
  );
}

function isVipExpiry(value: unknown): boolean {
  const expiry = value as Unverified<VipExpiry>;

  return (
    EXPIRY_TYPES.some((expiryType) => expiryType === expiry?.expiryType) &&
    (expiry?.expiryType === "fixed_date" ? areCounts(expiry.lifetimeSeconds) : expiry?.lifetimeSeconds === null)
  );
}

function isGameRules(value: unknown): value is GameRules {
  const rules = value as Unverified<GameRules>;
  const actions = rules?.actions as Unverified<GameRules["actions"]>;
  const cooldownSeconds = actions?.cooldownSeconds as Unverified<GameRules["actions"]["cooldownSeconds"]>;
  const goalCoins = actions?.goalCoins as Unverified<GameRules["actions"]["goalCoins"]>;
  const cupSquads = rules?.cupSquads as Unverified<GameRules["cupSquads"]>;
  const league = rules?.league as Unverified<GameRules["league"]>;
  const rankings = rules?.rankings as Unverified<GameRules["rankings"]>;
  const rounds = rules?.rounds as Unverified<GameRules["rounds"]>;
  const transfers = rules?.transfers as Unverified<GameRules["transfers"]>;
  const vip = rules?.vip as Unverified<GameRules["vip"]>;
  const expiry = vip?.expiry as Unverified<GameRules["vip"]["expiry"]>;

  return (
    areCounts(
      cooldownSeconds?.standard,
      cooldownSeconds?.vip,
      goalCoins?.free_kick,
      goalCoins?.penalty,
      goalCoins?.trail,
      cupSquads?.maxPlayers,
      league?.clubsMovedPerBoundary,
      league?.clubsPerDivision,
      rounds?.durationSeconds,
      rounds?.startHour,
      transfers?.initialPassQuantity,
      transfers?.proposalLifetimeSeconds,
      vip?.maxActiveSeconds,
    ) &&
    typeof cupSquads?.emptySquadAddsClubGoals === "boolean" &&
    isCurrentSeason(rules?.currentSeason) &&
    isListOf(league?.divisions, isDivision) &&
    [league?.drawBonus, league?.winBonus].every(isPrize) &&
    [rankings?.hour, rankings?.round, rankings?.season].every((prizes) => isListOf(prizes, isPlacementPrize)) &&
    isListOf(rules?.seasonRecords, isSeasonRecordPrize) &&
    isListOf(vip?.durationsSeconds, (duration) => areCounts(duration)) &&
    [expiry?.clubPrizes, expiry?.playerPrizes, expiry?.purchases].every(isVipExpiry)
  );
}

/** The rules and the prizes, for `/regras` and `/premiacoes`. The endpoint does not ask for a session. */
export function createGameRulesApi(client: ApiClient) {
  return {
    /** Throws when any part cannot be read: a missing prize would look like a prize that does not exist. */
    async getGameRules(signal?: AbortSignal): Promise<GameRules> {
      const gameRules = await client.get<unknown>("/game-rules", { signal });

      if (!isGameRules(gameRules)) {
        throw new Error("The API answered with rules that cannot be read");
      }

      return gameRules;
    },
  };
}

export const gameRulesApi = createGameRulesApi(apiClient);
