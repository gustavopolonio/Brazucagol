import { apiClient, type createApiClient } from "./api-client.ts";
import { getClubPath } from "./clubs-api.ts";
import { isDateText, readList, type Unverified } from "./game-data-api.ts";
import type { PlayerItem } from "./inventory-api.ts";
import { isClubRole, type ClubRole } from "./transfer-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post" | "put">;

const PAYMENT_METHODS = ["coins", "real_money"] as const;
const PROPOSAL_STATUSES = ["pending", "accepted", "denied", "expired", "cancelled"] as const;

/** The most characters that the API accepts in the reason of an item given to a player. */
export const GIVE_REASON_MAX_LENGTH = 255;

/** The roles that a leader can give. The presidency is only claimed. */
export type AssignableClubRole = Exclude<ClubRole, "player" | "president">;

/** What the rules of the roles need to know about the logged in player, from `GET /players/me`. */
export type ClubViewer = {
  hasScheduledTransfer: boolean;
  id: string;
  isVipActive: boolean;
  /** `null` when the player is not a member of the club. */
  role: ClubRole | null;
};

/** One item of `GET /store/items`. */
export type StoreItem = Pick<PlayerItem, "id" | "name"> & {
  /** In coins, in spite of the name in the API. `null` when it is only sold for real money. */
  coinPrice: number | null;
  type: string;
};

/** One item that the club gave to a player, from `GET /clubs/:clubId/item-transfers`. */
export type ClubItemTransfer = {
  createdAt: string;
  id: string;
  name: string;
  playerName: string;
  quantity: number;
  reason: string;
};

/** One item that the club bought, from `GET /clubs/:clubId/purchases`. */
export type ClubPurchase = {
  id: string;
  name: string;
  paymentMethod: (typeof PAYMENT_METHODS)[number];
  purchasedAt: string;
  quantity: number;
  /** In coins, or in cents of real. */
  unitPrice: number;
};

/** One proposal of `GET /clubs/:clubId/transfer-proposals`, open or not. The dates are in ISO 8601. */
export type ClubSentProposal = {
  createdAt: string;
  expiresAt: string;
  id: string;
  /** It stays "pending" after `expiresAt`, until a worker of the server changes it. */
  status: (typeof PROPOSAL_STATUSES)[number];
  targetPlayer: { id: string; name: string };
};

export type ClubSentProposalsPage = { proposals: ClubSentProposal[]; total: number };

export type ItemGift = { itemId: string; quantity: number; reason: string; targetPlayerId: string };

type PlayerResponse = {
  club: { id: string; role: ClubRole } | null;
  id: string;
  isVipActive: boolean;
  nextClub: object | null;
};

type StoreItemResponse = Omit<StoreItem, "coinPrice"> & { coinPriceCents: number | null };

function isPlayerResponse(value: unknown): value is PlayerResponse {
  const player = value as Unverified<PlayerResponse>;
  const club = player?.club as Unverified<NonNullable<PlayerResponse["club"]>>;

  return (
    typeof player?.id === "string" &&
    typeof player.isVipActive === "boolean" &&
    typeof player.nextClub === "object" &&
    (club === null || (typeof club?.id === "string" && isClubRole(club.role)))
  );
}

function isStoreItemResponse(value: unknown): value is StoreItemResponse {
  const item = value as Unverified<StoreItemResponse>;

  return (
    typeof item?.id === "string" &&
    typeof item.name === "string" &&
    typeof item.type === "string" &&
    (item.coinPriceCents === null || Number.isInteger(item.coinPriceCents))
  );
}

function isItemTransfer(value: unknown): value is ClubItemTransfer {
  const transfer = value as Unverified<ClubItemTransfer>;

  return (
    typeof transfer?.id === "string" &&
    typeof transfer.name === "string" &&
    typeof transfer.playerName === "string" &&
    Number.isInteger(transfer.quantity) &&
    typeof transfer.reason === "string" &&
    isDateText(transfer.createdAt)
  );
}

export function isPurchase(value: unknown): value is ClubPurchase {
  const purchase = value as Unverified<ClubPurchase>;

  return (
    typeof purchase?.id === "string" &&
    typeof purchase.name === "string" &&
    PAYMENT_METHODS.some((paymentMethod) => paymentMethod === purchase.paymentMethod) &&
    Number.isInteger(purchase.quantity) &&
    Number.isInteger(purchase.unitPrice) &&
    isDateText(purchase.purchasedAt)
  );
}

function isSentProposal(value: unknown): value is ClubSentProposal {
  const proposal = value as Unverified<ClubSentProposal>;
  const targetPlayer = proposal?.targetPlayer as Unverified<ClubSentProposal["targetPlayer"]>;

  return (
    typeof proposal?.id === "string" &&
    PROPOSAL_STATUSES.some((status) => status === proposal.status) &&
    isDateText(proposal.createdAt) &&
    isDateText(proposal.expiresAt) &&
    typeof targetPlayer?.id === "string" &&
    typeof targetPlayer.name === "string"
  );
}

/** What the members of a club can do in it. The server decides everything: here it is only asked for. */
export function createClubManagementApi(client: ApiClient) {
  return {
    async getViewer(clubId: string, signal?: AbortSignal): Promise<ClubViewer> {
      const player = await client.get<unknown>("/players/me", { signal });

      if (!isPlayerResponse(player)) {
        throw new Error("The API answered with a player that cannot be read");
      }

      return {
        hasScheduledTransfer: player.nextClub !== null,
        id: player.id,
        isVipActive: player.isVipActive,
        role: player.club?.id === clubId ? player.club.role : null,
      };
    },

    /** The items on sale. */
    async getStoreItems(signal?: AbortSignal): Promise<StoreItem[]> {
      const response = await client.get<Unverified<{ items: unknown }>>("/store/items", { signal });

      return readList(response?.items, isStoreItemResponse).map(({ coinPriceCents, id, name, type }) => ({
        coinPrice: coinPriceCents,
        id,
        name,
        type,
      }));
    },

    /** From the newest to the oldest. Only for the members of the club. */
    async getItemTransfers(clubId: string, signal?: AbortSignal): Promise<ClubItemTransfer[]> {
      const response = await client.get<Unverified<{ transfers: unknown }>>(
        `${getClubPath(clubId)}/item-transfers`,
        { signal },
      );

      return readList(response?.transfers, isItemTransfer);
    },

    /** From the newest to the oldest. Only for the members of the club. */
    async getPurchases(clubId: string, signal?: AbortSignal): Promise<ClubPurchase[]> {
      const response = await client.get<Unverified<{ purchases: unknown }>>(`${getClubPath(clubId)}/purchases`, {
        signal,
      });

      return readList(response?.purchases, isPurchase);
    },

    /** From the newest to the oldest. Only for the president and the vice-president. */
    async getSentProposals(
      clubId: string,
      { limit, page }: { limit: number; page: number },
      signal?: AbortSignal,
    ): Promise<ClubSentProposalsPage> {
      const response = await client.get<Unverified<ClubSentProposalsPage>>(
        `${getClubPath(clubId)}/transfer-proposals`,
        { query: { limit, page }, signal },
      );
      const total = response?.total;

      if (typeof total !== "number") {
        throw new Error("The API answered without the number of proposals");
      }

      return { proposals: readList(response?.proposals, isSentProposal), total };
    },

    async assignRole(clubId: string, targetPlayerId: string, roleToAssign: AssignableClubRole): Promise<void> {
      await client.post(`${getClubPath(clubId)}/roles/assign`, { body: { roleToAssign, targetPlayerId } });
    },

    async removeRole(clubId: string, targetPlayerId: string): Promise<void> {
      await client.post(`${getClubPath(clubId)}/roles/remove`, { body: { targetPlayerId } });
    },

    /** For every role, except the president. */
    async removeOwnRole(clubId: string): Promise<void> {
      await client.post(`${getClubPath(clubId)}/roles/self-remove`);
    },

    async claimPresidency(clubId: string): Promise<void> {
      await client.post(`${getClubPath(clubId)}/presidency/claim`);
    },

    async resignPresidency(clubId: string): Promise<void> {
      await client.post(`${getClubPath(clubId)}/presidency/resign`);
    },

    async giveItem(clubId: string, gift: ItemGift): Promise<void> {
      await client.post(`${getClubPath(clubId)}/items/give`, { body: gift });
    },

    /** Pays with the coins of the club. */
    async buyItem(clubId: string, storeItemId: string, quantity: number): Promise<void> {
      await client.post(`${getClubPath(clubId)}/items/purchase`, { body: { quantity, storeItemId } });
    },

    /** Replaces the whole squad. */
    async setCupSquad(clubId: string, cupId: string, playerIds: string[]): Promise<void> {
      await client.put(`${getClubPath(clubId)}/cups/${encodeURIComponent(cupId)}/squad`, { body: { playerIds } });
    },
  };
}

export type ClubManagementApi = ReturnType<typeof createClubManagementApi>;

export const clubManagementApi = createClubManagementApi(apiClient);
