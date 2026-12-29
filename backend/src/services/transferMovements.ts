import { z } from "zod";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import { db } from "@/lib/drizzle";
import { listLatestTransferMovements } from "@/repositories/transferMovementsRepository";

const transferMovementClubSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  logoUrl: z.string().nullable(),
});

/** Response of `GET /transfer-market/movements`: completed transfers only, newest first. */
export const transferMovementsSchema = z.strictObject({
  movements: z.array(
    z.strictObject({
      // A deleted player keeps only the id (as in the chat); the name is DELETED_PLAYER_NAME
      player: z.strictObject({ id: z.uuid(), name: z.string(), isDeleted: z.boolean() }),
      fromClub: transferMovementClubSchema,
      toClub: transferMovementClubSchema,
      // When the player actually changed clubs, not when a scheduled transfer was requested
      transferredAt: z.iso.datetime(),
      // True when the transfer waited for the round in progress to end, false when it was immediate
      tookEffectNextRound: z.boolean(),
    })
  ),
});

export type TransferMovements = z.infer<typeof transferMovementsSchema>;

interface GetLatestTransferMovementsParams {
  limit: number;
}

export async function getLatestTransferMovements({
  limit,
}: GetLatestTransferMovementsParams): Promise<TransferMovements> {
  const movements = await listLatestTransferMovements({ db, limit });

  const response = transferMovementsSchema.safeParse({
    movements: movements.map((movement) => ({
      ...movement,
      player: {
        id: movement.player.id,
        name: movement.player.deletedAt ? DELETED_PLAYER_NAME : movement.player.name,
        isDeleted: movement.player.deletedAt !== null,
      },
      transferredAt: movement.transferredAt.toISOString(),
    })),
  });

  if (!response.success) {
    // Not rethrown as a ZodError, which the error handler reports as an invalid request (400).
    throw new Error("Invalid transfer movements response.", { cause: response.error });
  }

  return response.data;
}
