import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { listPlayerInventoryLotsByPlayerId } from "@/repositories/playerItemsRepository";
import { buildInventory } from "@/services/itemLots";
import { db } from "@/lib/drizzle";

export interface GetLoggedPlayerInventoryParams {
  userId: string;
}

export async function getLoggedPlayerInventory({ userId }: GetLoggedPlayerInventoryParams) {
  const player = await getPlayerIdByUserId({
    db,
    userId,
  });

  if (!player) {
    throw new Error("Player not found.");
  }

  const lots = await listPlayerInventoryLotsByPlayerId({
    db,
    playerId: player.id,
  });

  return buildInventory(lots, new Date());
}
