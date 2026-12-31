/** Shown instead of the real name of a player whose account was deleted, wherever the player is still listed. */
export const DELETED_PLAYER_NAME = "Jogador aposentado";

/** Why the pending share claim of a deleted player was rejected. */
export const DELETED_PLAYER_SHARE_CLAIM_REJECT_REASON = "account deleted";

/**
 * Replaces the Instagram account in the share claims of a deleted player. The "-" never exists in a real one,
 * and the whole id is there (in base 36, to fit in the 30 characters of the column), so no two are the same.
 */
export function getDeletedPlayerInstagramHandle(playerId: string): string {
  return `del-${BigInt(`0x${playerId.replaceAll("-", "")}`).toString(36)}`;
}
