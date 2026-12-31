import { listClubInventoryLotsByClubId } from "@/repositories/clubItemsRepository";
import { assertClubManagementAccess } from "@/services/clubAccess";
import { buildInventory } from "@/services/itemLots";
import { db } from "@/lib/drizzle";

export interface GetClubInventoryParams {
  userId: string;
  clubId: string;
}

export async function getClubInventory({ userId, clubId }: GetClubInventoryParams) {
  await assertClubManagementAccess({
    userId,
    clubId,
  });

  const lots = await listClubInventoryLotsByClubId({
    db,
    clubId,
  });

  return buildInventory(lots, new Date());
}
