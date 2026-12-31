import { apiClient, type createApiClient } from "./api-client.ts";
import { isPurchase, type ClubPurchase } from "./club-management-api.ts";
import { readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

/** One item of `GET /store/items`, which only has what is on sale. It has at least one of the two prices. */
export type StoreCatalogItem = {
  /** In coins, in spite of the name in the API. `null` when it is only sold for real money. */
  coinPrice: number | null;
  /** Only the VIPs have it. */
  durationSeconds: number | null;
  id: string;
  name: string;
  /** `null` when it is only sold for coins. */
  realMoneyPriceCents: number | null;
  /** Not only the types that this version of the app knows. */
  type: string;
};

export type CoinStoreItem = StoreCatalogItem & { coinPrice: number };

export type RealMoneyStoreItem = StoreCatalogItem & { realMoneyPriceCents: number };

/** One purchase of `GET /players/purchases`. It has the same fields as the ones of a club. */
export type PlayerPurchase = ClubPurchase;

type StoreItemResponse = Omit<StoreCatalogItem, "coinPrice"> & { coinPriceCents: number | null };

function isPrice(value: unknown): value is number | null {
  return value === null || (Number.isInteger(value) && Number(value) >= 0);
}

function isStoreItemResponse(value: unknown): value is StoreItemResponse {
  const item = value as Unverified<StoreItemResponse>;

  return (
    typeof item?.id === "string" &&
    typeof item.name === "string" &&
    typeof item.type === "string" &&
    (item.durationSeconds === null || Number.isInteger(item.durationSeconds)) &&
    isPrice(item.coinPriceCents) &&
    isPrice(item.realMoneyPriceCents) &&
    (item.coinPriceCents !== null || item.realMoneyPriceCents !== null)
  );
}

export function isSoldForCoins(item: StoreCatalogItem): item is CoinStoreItem {
  return item.coinPrice !== null;
}

export function isSoldForRealMoney(item: StoreCatalogItem): item is RealMoneyStoreItem {
  return item.realMoneyPriceCents !== null;
}

/** The store of the logged in player. The server decides every purchase: here it is only asked for. */
export function createStoreApi(client: ApiClient) {
  return {
    async getItems(signal?: AbortSignal): Promise<StoreCatalogItem[]> {
      const response = await client.get<Unverified<{ items: unknown }>>("/store/items", { signal });

      return readList(response?.items, isStoreItemResponse).map(
        ({ coinPriceCents, durationSeconds, id, name, realMoneyPriceCents, type }) => ({
          coinPrice: coinPriceCents,
          durationSeconds,
          id,
          name,
          realMoneyPriceCents,
          type,
        }),
      );
    },

    async getCoins(signal?: AbortSignal): Promise<number> {
      const response = await client.get<Unverified<{ coins: number }>>("/players/coins", { signal });
      const coins = response?.coins;

      if (typeof coins !== "number" || !Number.isInteger(coins)) {
        throw new Error("The API answered without the coins of the player");
      }

      return coins;
    },

    /** From the newest to the oldest. */
    async getPurchases(signal?: AbortSignal): Promise<PlayerPurchase[]> {
      const response = await client.get<Unverified<{ purchases: unknown }>>("/players/purchases", { signal });

      return readList(response?.purchases, isPurchase);
    },

    /** Pays with the coins of the player. */
    async buyItem(storeItemId: string, quantity: number): Promise<void> {
      await client.post("/store/purchases", { body: { quantity, storeItemId } });
    },
  };
}

export const storeApi = createStoreApi(apiClient);
