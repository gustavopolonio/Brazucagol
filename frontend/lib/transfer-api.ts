import { apiClient, type createApiClient } from "./api-client.ts";
import { readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

/** The most entries that the API returns in one page. */
const PAGE_LIMIT = 100;

/** Only so that a server that repeats the same page forever cannot keep the app loading. */
const MAX_PAGES = 20;

const CLUB_ROLES = ["president", "vice_president", "director", "captain", "player"] as const;

export type ClubRole = (typeof CLUB_ROLES)[number];

export type ApiClub = {
  id: string;
  logoUrl: string | null;
  name: string;
};

/** One club of `GET /clubs`. */
export type ListedClub = ApiClub & {
  region: string | null;
};

/** What a transfer needs to know about the logged in player, from `GET /players/me`. */
export type TransferPlayer = {
  club: (ApiClub & { role: ClubRole }) | null;
  /** Club of a scheduled transfer, which the player joins when the current round ends. */
  nextClub: ApiClub | null;
  transferPassesCount: number;
};

/** One player of `GET /clubs/:clubId/players`. */
export type ClubPlayer = {
  id: string;
  name: string;
  role: ClubRole;
};

/** One open proposal of `GET /players/me/transfer-proposals`. The dates are in ISO 8601. */
export type ReceivedProposal = {
  createdAt: string;
  expiresAt: string;
  id: string;
  proposerClub: ApiClub;
};

export type TransferPass = {
  itemId: string;
  quantity: number;
};

type InventoryItem = {
  id: string;
  quantity: number;
  type: string;
};

type PlayerResponse = {
  club: TransferPlayer["club"];
  items: InventoryItem[];
  nextClub: ApiClub | null;
};

type ListResponse = {
  clubs: unknown;
  items: unknown;
  players: unknown;
  proposals: unknown;
};

function isClub(value: unknown): value is ApiClub {
  const club = value as Unverified<ApiClub>;

  return (
    typeof club?.id === "string" &&
    typeof club.name === "string" &&
    (club.logoUrl === null || typeof club.logoUrl === "string")
  );
}

function isListedClub(value: unknown): value is ListedClub {
  const region = (value as Unverified<ListedClub>)?.region;

  return isClub(value) && (region === null || typeof region === "string");
}

export function isClubRole(value: unknown): value is ClubRole {
  return CLUB_ROLES.some((clubRole) => clubRole === value);
}

function isClubOfPlayer(value: unknown): value is NonNullable<TransferPlayer["club"]> {
  return isClub(value) && isClubRole((value as Unverified<{ role: ClubRole }>)?.role);
}

export function isClubPlayer(value: unknown): value is ClubPlayer {
  const player = value as Unverified<ClubPlayer>;

  return typeof player?.id === "string" && typeof player.name === "string" && isClubRole(player.role);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isReceivedProposal(value: unknown): value is ReceivedProposal {
  const proposal = value as Unverified<ReceivedProposal>;

  return (
    typeof proposal?.id === "string" &&
    isDate(proposal.createdAt) &&
    isDate(proposal.expiresAt) &&
    isClub(proposal.proposerClub)
  );
}

function isInventoryItem(value: unknown): value is InventoryItem {
  const item = value as Unverified<InventoryItem>;

  return typeof item?.id === "string" && typeof item.type === "string" && Number.isInteger(item.quantity);
}

function readTransferPasses(items: unknown): TransferPass[] {
  return readList(items, isInventoryItem)
    .filter(({ quantity, type }) => type === "transfer_pass" && quantity > 0)
    .map(({ id, quantity }) => ({ itemId: id, quantity }));
}

/** Clubs, transfer passes and transfer proposals. The server decides every transfer: here it is only asked for. */
export function createTransferApi(client: ApiClient) {
  async function getAllPages<Entry>(
    path: `/${string}`,
    listName: "clubs" | "proposals",
    isEntry: (value: unknown) => value is Entry,
    signal?: AbortSignal,
  ): Promise<Entry[]> {
    const entries: unknown[] = [];

    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const response = await client.get<Unverified<ListResponse>>(path, {
        query: { limit: PAGE_LIMIT, page },
        signal,
      });
      const pageEntries = response?.[listName];

      if (!Array.isArray(pageEntries)) {
        throw new Error("The API answered without the list");
      }

      entries.push(...pageEntries);

      if (pageEntries.length < PAGE_LIMIT) {
        break;
      }
    }

    return readList(entries, isEntry);
  }

  return {
    async getPlayer(signal?: AbortSignal): Promise<TransferPlayer> {
      const response = await client.get<Unverified<PlayerResponse>>("/players/me", { signal });
      const club = response?.club;
      const nextClub = response?.nextClub;

      if ((club !== null && !isClubOfPlayer(club)) || (nextClub !== null && !isClub(nextClub))) {
        throw new Error("The API answered with a player that cannot be read");
      }

      return {
        club,
        nextClub,
        transferPassesCount: readTransferPasses(response?.items).reduce(
          (passesCount, { quantity }) => passesCount + quantity,
          0,
        ),
      };
    },

    /** Every club, in alphabetical order. */
    getClubs(signal?: AbortSignal): Promise<ListedClub[]> {
      return getAllPages("/clubs", "clubs", isListedClub, signal);
    },

    /** Every club except the one of the player, in alphabetical order. */
    getTransferMarketClubs(signal?: AbortSignal): Promise<ApiClub[]> {
      return getAllPages("/transfer-market/clubs", "clubs", isClub, signal);
    },

    async getClubPlayers(clubId: string, signal?: AbortSignal): Promise<ClubPlayer[]> {
      const response = await client.get<Unverified<ListResponse>>(`/clubs/${clubId}/players`, { signal });

      return readList(response?.players, isClubPlayer);
    },

    /** `null` when the club has none. Only its president, vice-president and directors can ask. */
    async getClubTransferPass(clubId: string, signal?: AbortSignal): Promise<TransferPass | null> {
      const response = await client.get<Unverified<ListResponse>>(`/clubs/${clubId}/items`, { signal });

      return readTransferPasses(response?.items)[0] ?? null;
    },

    /** The proposals that the player can still answer, from the newest to the oldest. */
    getReceivedProposals(signal?: AbortSignal): Promise<ReceivedProposal[]> {
      return getAllPages("/players/me/transfer-proposals", "proposals", isReceivedProposal, signal);
    },

    /** Uses one transfer pass. Returns if the player only moves when the current round ends, or `null` when the answer does not say it. */
    async switchClub(targetClubId: string): Promise<boolean | null> {
      return readTakesEffectNextRound(
        await client.post("/players/items/transfer-pass/use", { body: { targetClubId } }),
      );
    },

    /** Returns the same as `switchClub`. */
    async acceptProposal(proposalId: string): Promise<boolean | null> {
      return readTakesEffectNextRound(await client.post(`/transfer-proposals/${proposalId}/accept`));
    },

    async denyProposal(proposalId: string): Promise<void> {
      await client.post(`/transfer-proposals/${proposalId}/deny`);
    },

    async cancelProposal(proposalId: string): Promise<void> {
      await client.post(`/transfer-proposals/${proposalId}/cancel`);
    },

    /** Returns the id of the proposal, or `null` when the answer does not say it. */
    async createProposal(targetPlayerId: string, transferPassItemId: string): Promise<string | null> {
      const response = await client.post<Unverified<{ proposalId: string }>>("/transfer-proposals", {
        body: { targetPlayerId, transferPassItemId },
      });

      return typeof response?.proposalId === "string" ? response.proposalId : null;
    },
  };
}

function readTakesEffectNextRound(value: unknown): boolean | null {
  const takesEffectNextRound = (value as Unverified<{ takesEffectNextRound: boolean }>)?.takesEffectNextRound;

  return typeof takesEffectNextRound === "boolean" ? takesEffectNextRound : null;
}

export const transferApi = createTransferApi(apiClient);
