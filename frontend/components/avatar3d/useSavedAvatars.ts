"use client";

import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { getAvatarClient } from "@/lib/avatar";
import { avatarApi, type SavedAvatar } from "@/lib/avatar-api";
import { getAvatarErrorFeedback } from "@/lib/avatar-messages";

import type { Avatar3dConfig } from "./avatar3dConfig";

export const CREATE_SAVED_AVATAR_ACTION_ID = "create-saved-avatar";

/** Only with real data. */
export function useSavedAvatars() {
  // It also loads the session again when the API refuses it, after each action too.
  const { content, refresh, reload } = useServerData(
    avatarApi.getSavedAvatars,
    "Não foi possível carregar os seus avatares salvos.",
  );
  const { feedback, run, runningActionId } = useServerAction(refresh);

  return {
    content,
    createSavedAvatar: (name: string, config: Avatar3dConfig, onCreated: () => void) =>
      run(CREATE_SAVED_AVATAR_ACTION_ID, () =>
        avatarApi.createSavedAvatar(name, config).then(
          () => {
            onCreated();
            return { text: `“${name}” foi guardado.`, tone: "success" };
          },
          (error: unknown) => getAvatarErrorFeedback("create", error),
        ),
      ),
    deleteSavedAvatar: ({ id, name }: SavedAvatar) =>
      run(id, () =>
        avatarApi.deleteSavedAvatar(id).then(
          () => ({ text: `“${name}” foi excluído.`, tone: "success" }),
          (error: unknown) => getAvatarErrorFeedback("delete", error),
        ),
      ),
    equipSavedAvatar: ({ id, name }: SavedAvatar, onEquipped: (config: Avatar3dConfig) => void) =>
      run(id, async () => {
        try {
          const equippedConfig = await getAvatarClient()?.equip(id);

          if (equippedConfig) {
            onEquipped(equippedConfig);
          }

          return { text: `Agora você está usando “${name}”.`, tone: "success" };
        } catch (error) {
          return getAvatarErrorFeedback("equip", error);
        }
      }),
    feedback,
    reload,
    runningActionId,
  };
}
