import { apiClient, type createApiClient } from "./api-client.ts";
import { isItemLot, type ItemLot } from "./item-lots.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get" | "post">;

const INVENTORY_ITEM_TYPES = ["vip", "transfer_pass", "avatar_item"] as const;

/** One item of `GET /players/items` or of `GET /clubs/:clubId/items`. */
export type PlayerItem = {
  durationSeconds: number | null;
  id: string;
  /** From the one that expires first to the ones that never expire. The server uses them in this order. */
  lots: ItemLot[];
  name: string;
  /** The sum of the lots. */
  quantity: number;
  type: (typeof INVENTORY_ITEM_TYPES)[number];
};

export type ItemInventory = {
  /** What expired and cannot be used anymore. An item can be in both lists, with other lots. */
  expiredItems: PlayerItem[];
  items: PlayerItem[];
};

type ConsumeVipResponse = {
  itemId: string;
  newVipExpiresAt: string;
  playerId: string;
  quantityConsumed: number;
  remainingQuantity: number;
};

/** What was read from the API. Nothing is known about its fields until they are checked. */
type Unverified<Value> = { [Key in keyof Value]?: unknown } | null | undefined;

export function isPlayerItem(value: unknown): value is PlayerItem {
  const item = value as Unverified<PlayerItem>;

  return (
    typeof item?.id === "string" &&
    typeof item.name === "string" &&
    Number.isInteger(item.quantity) &&
    Array.isArray(item.lots) &&
    item.lots.every(isItemLot) &&
    (item.durationSeconds === null || Number.isInteger(item.durationSeconds)) &&
    INVENTORY_ITEM_TYPES.some((itemType) => itemType === item.type)
  );
}

export function createInventoryApi(client: ApiClient) {
  return {
    /** Leaves out the items that this version of the app cannot read, and throws when there is no list. */
    async getPlayerItems(signal?: AbortSignal): Promise<ItemInventory> {
      const response = await client.get<Unverified<ItemInventory>>("/players/items", { signal });

      if (!Array.isArray(response?.items) || !Array.isArray(response.expiredItems)) {
        throw new Error("The API answered without the list of items");
      }

      return {
        expiredItems: response.expiredItems.filter(isPlayerItem),
        items: response.items.filter(isPlayerItem),
      };
    },

    /** Returns when the VIP of the player ends now, or `null` when the answer does not say it. */
    async consumeVip(itemId: string, quantity: number): Promise<Date | null> {
      const response = await client.post<Unverified<ConsumeVipResponse>>("/players/items/vip/consume", {
        body: { itemId, quantity },
      });
      const vipExpiresAt = new Date(typeof response?.newVipExpiresAt === "string" ? response.newVipExpiresAt : NaN);

      return Number.isNaN(vipExpiresAt.getTime()) ? null : vipExpiresAt;
    },
  };
}

export type InventoryApi = ReturnType<typeof createInventoryApi>;

export const inventoryApi = createInventoryApi(apiClient);
