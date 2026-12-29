import { db } from "@/lib/drizzle";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { listAvailableStoreItems } from "@/repositories/storeItemsRepository";
import { buyStoreItemWithPlayerCoins } from "@/services/playerEconomy";

export async function getStoreCatalog() {
  return {
    items: await listAvailableStoreItems({ db }),
  };
}

interface BuyLoggedPlayerStoreItemWithCoinsParams {
  userId: string;
  storeItemId: string;
  quantity: number;
}

export async function buyLoggedPlayerStoreItemWithCoins({
  userId,
  storeItemId,
  quantity,
}: BuyLoggedPlayerStoreItemWithCoinsParams) {
  const player = await getPlayerIdByUserId({
    db,
    userId,
  });

  if (!player) {
    throw new Error("Player not found.");
  }

  return buyStoreItemWithPlayerCoins({
    actorPlayerId: player.id,
    storeItemId,
    quantity,
  });
}
