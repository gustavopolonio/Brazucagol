import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";
import { completeAvatar3dConfig } from "../components/avatar3d/avatar3dOptions.ts";

type AvatarDraftState = {
  clearDraft: () => void;
  /** Whose edits they are: another account may log in. */
  draft: { config: Avatar3dConfig; userId: string } | null;
  getDraft: (userId: string | null) => Avatar3dConfig | null;
  keepDraft: (config: Avatar3dConfig, userId: string) => void;
};

/**
 * What the player changed in the editor and did not save yet. It is kept in the tab because the login, when the
 * session ends, leaves the page. Also the look of a player that is not created yet.
 */
export const useAvatarDraftStore = create<AvatarDraftState>()(
  persist(
    (set, get) => ({
      clearDraft: () => set({ draft: null }),
      draft: null,
      getDraft: (userId) => {
        const { draft } = get();
        return draft && draft.userId === userId ? completeAvatar3dConfig(draft.config) : null;
      },
      keepDraft: (config, userId) => set({ draft: { config, userId } }),
    }),
    { name: "brazucagol:avatar-draft", storage: createJSONStorage(() => sessionStorage) },
  ),
);
