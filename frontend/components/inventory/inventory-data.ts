import type { ActiveVipState } from "@/components/layout/player-summary-view";
import type { InventoryApi, ItemInventory, PlayerItem } from "@/lib/inventory-api";
import type { ItemLot } from "@/lib/item-lots";

import { create } from "zustand";

import { ApiError } from "../../lib/api-client.ts";
import { DAY_SECONDS, HOUR_SECONDS, MAX_ACTIVE_VIP_SECONDS } from "./vip-time.ts";

export type InventoryItem = Omit<PlayerItem, "durationSeconds"> & { durationSeconds?: number };

type MockInventory = ItemInventory & { vipExpiresAt: Date };

function getMockDate(daysFromNow: number): string {
  return new Date(Date.now() + daysFromNow * DAY_SECONDS * 1000).toISOString();
}

function createMockItem(item: Pick<PlayerItem, "durationSeconds" | "id" | "name" | "type">, lots: ItemLot[]): PlayerItem {
  return { ...item, lots, quantity: lots.reduce((totalQuantity, { quantity }) => totalQuantity + quantity, 0) };
}

const MOCK_VIP_7_DAYS = {
  durationSeconds: 7 * DAY_SECONDS,
  id: "vip-7-days",
  name: "VIP 7 dias",
  type: "vip",
} as const;

/** The VIP of 15 days is refused, because the player already has a week of active VIP. */
const useMockInventoryStore = create<MockInventory>(() => ({
  expiredItems: [
    createMockItem(MOCK_VIP_7_DAYS, [{ expiresAt: getMockDate(-4), expiryType: "fixed_date", quantity: 1 }]),
  ],
  items: [
    createMockItem(MOCK_VIP_7_DAYS, [
      { expiresAt: getMockDate(3), expiryType: "fixed_date", quantity: 1 },
      { expiresAt: getMockDate(40), expiryType: "end_of_next_season", quantity: 1 },
    ]),
    createMockItem({ durationSeconds: 15 * DAY_SECONDS, id: "vip-15-days", name: "VIP 15 dias", type: "vip" }, [
      { expiresAt: null, expiryType: "end_of_next_season", quantity: 1 },
    ]),
    createMockItem({ durationSeconds: 1.5 * HOUR_SECONDS, id: "vip-1-hour-30-minutes", name: "VIP 1 hora e 30 minutos", type: "vip" }, [
      { expiresAt: null, expiryType: "never", quantity: 1 },
    ]),
    createMockItem({ durationSeconds: null, id: "transfer-pass", name: "Passe de Transferência", type: "transfer_pass" }, [
      { expiresAt: null, expiryType: "never", quantity: 3 },
    ]),
  ],
  vipExpiresAt: new Date(getMockDate(7)),
}));

/** Takes the lots that expire first, like the server. */
function takeFromMockItem({ lots, ...item }: PlayerItem, quantity: number): PlayerItem {
  let missingQuantity = quantity;
  const remainingLots = lots.map((lot) => {
    const takenQuantity = Math.min(lot.quantity, missingQuantity);
    missingQuantity -= takenQuantity;

    return { ...lot, quantity: lot.quantity - takenQuantity };
  });

  return createMockItem(item, remainingLots.filter((lot) => lot.quantity > 0));
}

/** Answers like the server, with the refusal of the limit too. It starts again when the page is reloaded. */
export const mockInventoryApi: InventoryApi = {
  getPlayerItems: async () => useMockInventoryStore.getState(),

  async consumeVip(itemId, quantity) {
    const { items, vipExpiresAt } = useMockInventoryStore.getState();
    const durationSeconds = items.find(({ id }) => id === itemId)?.durationSeconds ?? 0;
    const availableSeconds = MAX_ACTIVE_VIP_SECONDS - Math.ceil((vipExpiresAt.getTime() - Date.now()) / 1000);

    if (durationSeconds * quantity > availableSeconds) {
      throw new ApiError({
        responseBody: {
          availableSeconds,
          error: "active_vip_limit_exceeded",
          maxActiveVipSeconds: MAX_ACTIVE_VIP_SECONDS,
        },
        serverMessage: null,
        status: 409,
      });
    }

    const newVipExpiresAt = new Date(vipExpiresAt.getTime() + durationSeconds * quantity * 1000);
    useMockInventoryStore.setState({
      items: items
        .map((item) => (item.id === itemId ? takeFromMockItem(item, quantity) : item))
        .filter((item) => item.quantity > 0),
      vipExpiresAt: newVipExpiresAt,
    });

    return newVipExpiresAt;
  },
};

export function useMockActiveVip(): ActiveVipState {
  const vipExpiresAt = useMockInventoryStore((state) => state.vipExpiresAt);

  return { failure: null, profile: { isVipActive: true, vipExpiresAt } };
}
