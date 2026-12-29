import { db, type Transaction } from "@/lib/drizzle";
import {
  getPlayerAvatarByUserId,
  getPlayerIdByUserId,
  getPlayerIdByUserIdForUpdate,
  updatePlayerAvatar,
} from "@/repositories/playerRepository";
import {
  countPlayerSavedAvatars,
  createPlayerSavedAvatar,
  deletePlayerSavedAvatar,
  getPlayerSavedAvatarById,
  getPlayerSavedAvatarByName,
  listPlayerSavedAvatars,
  type PlayerSavedAvatarRow,
  updatePlayerSavedAvatar,
} from "@/repositories/playerSavedAvatarsRepository";
import { type PlayerAvatarConfig, readStoredAvatarConfig } from "@/utils/avatarConfig";

export const MAX_SAVED_AVATARS_PER_PLAYER = 10;

interface LoggedPlayerParams {
  userId: string;
}

interface LoggedPlayerSavedAvatarParams extends LoggedPlayerParams {
  avatarId: string;
}

interface SetLoggedPlayerAvatarParams extends LoggedPlayerParams {
  avatar: PlayerAvatarConfig;
}

interface SaveLoggedPlayerAvatarParams extends LoggedPlayerParams {
  name: string;
  config: PlayerAvatarConfig;
}

interface UpdateLoggedPlayerSavedAvatarParams extends LoggedPlayerSavedAvatarParams {
  name?: string;
  config?: PlayerAvatarConfig;
}

function toSavedAvatar(savedAvatar: PlayerSavedAvatarRow) {
  return { ...savedAvatar, config: readStoredAvatarConfig(savedAvatar.config) };
}

async function getLoggedPlayerId({ userId }: LoggedPlayerParams): Promise<string> {
  const player = await getPlayerIdByUserId({ db, userId });

  if (!player) {
    throw new Error("Player not found.");
  }

  return player.id;
}

// Saved avatar writes lock the player row, so the limit and name checks cannot race.
async function lockLoggedPlayerId(
  transaction: Transaction,
  { userId }: LoggedPlayerParams
): Promise<string> {
  const player = await getPlayerIdByUserIdForUpdate({ db: transaction, userId });

  if (!player) {
    throw new Error("Player not found.");
  }

  return player.id;
}

export async function getLoggedPlayerAvatar({ userId }: LoggedPlayerParams) {
  const player = await getPlayerAvatarByUserId({ db, userId });

  if (!player) {
    throw new Error("Player not found.");
  }

  return { avatar: player.avatar && readStoredAvatarConfig(player.avatar) };
}

export async function setLoggedPlayerAvatar({ userId, avatar }: SetLoggedPlayerAvatarParams) {
  const playerId = await getLoggedPlayerId({ userId });
  const player = await updatePlayerAvatar({ db, playerId, avatar });

  if (!player) {
    throw new Error("Player not found.");
  }

  return { avatar: player.avatar };
}

export async function getLoggedPlayerSavedAvatars({ userId }: LoggedPlayerParams) {
  const playerId = await getLoggedPlayerId({ userId });

  const savedAvatars = await listPlayerSavedAvatars({ db, playerId });

  return { savedAvatars: savedAvatars.map(toSavedAvatar) };
}

export async function saveLoggedPlayerAvatar({
  userId,
  name,
  config,
}: SaveLoggedPlayerAvatarParams) {
  return db.transaction(async (transaction) => {
    const playerId = await lockLoggedPlayerId(transaction, { userId });
    const savedAvatarsCount = await countPlayerSavedAvatars({ db: transaction, playerId });

    if (savedAvatarsCount >= MAX_SAVED_AVATARS_PER_PLAYER) {
      throw new Error("Saved avatars limit reached.");
    }

    if (await getPlayerSavedAvatarByName({ db: transaction, playerId, name })) {
      throw new Error("Saved avatar name already used.");
    }

    return {
      savedAvatar: await createPlayerSavedAvatar({ db: transaction, playerId, name, config }),
    };
  });
}

export async function updateLoggedPlayerSavedAvatar({
  userId,
  avatarId,
  name,
  config,
}: UpdateLoggedPlayerSavedAvatarParams) {
  return db.transaction(async (transaction) => {
    const playerId = await lockLoggedPlayerId(transaction, { userId });

    // Checked before the name so another player's avatar id is always reported as not found.
    if (!(await getPlayerSavedAvatarById({ db: transaction, playerId, avatarId }))) {
      throw new Error("Saved avatar not found.");
    }

    if (name !== undefined) {
      const savedAvatarWithName = await getPlayerSavedAvatarByName({
        db: transaction,
        playerId,
        name,
      });

      if (savedAvatarWithName && savedAvatarWithName.id !== avatarId) {
        throw new Error("Saved avatar name already used.");
      }
    }

    const savedAvatar = await updatePlayerSavedAvatar({
      db: transaction,
      playerId,
      avatarId,
      name,
      config,
    });

    if (!savedAvatar) {
      throw new Error("Saved avatar not found.");
    }

    return { savedAvatar: toSavedAvatar(savedAvatar) };
  });
}

export async function deleteLoggedPlayerSavedAvatar({
  userId,
  avatarId,
}: LoggedPlayerSavedAvatarParams): Promise<void> {
  const playerId = await getLoggedPlayerId({ userId });

  if (!(await deletePlayerSavedAvatar({ db, playerId, avatarId }))) {
    throw new Error("Saved avatar not found.");
  }
}

export async function equipLoggedPlayerSavedAvatar({
  userId,
  avatarId,
}: LoggedPlayerSavedAvatarParams) {
  return db.transaction(async (transaction) => {
    const playerId = await lockLoggedPlayerId(transaction, { userId });
    const savedAvatar = await getPlayerSavedAvatarById({ db: transaction, playerId, avatarId });

    if (!savedAvatar) {
      throw new Error("Saved avatar not found.");
    }

    const player = await updatePlayerAvatar({
      db: transaction,
      playerId,
      avatar: readStoredAvatarConfig(savedAvatar.config),
    });

    if (!player) {
      throw new Error("Player not found.");
    }

    return { avatar: player.avatar };
  });
}
