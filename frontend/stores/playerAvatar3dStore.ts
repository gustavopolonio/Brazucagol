import { create } from "zustand";

import { DEFAULT_AVATAR_3D_CONFIG, type Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";
import { completeAvatar3dConfig } from "../components/avatar3d/avatar3dOptions.ts";
import type { ServerListFailure } from "../lib/server-list.ts";
import { SERVER_URL } from "../lib/server-url.ts";

type PlayerAvatar3dData = {
  avatar3dConfig: Avatar3dConfig;
  /** Why the avatar of the player could not be loaded. */
  failure: ServerListFailure | null;
  /** Until then `avatar3dConfig` is the default one, not the one of the player. Always true with mock data. */
  isLoaded: boolean;
  ownedOptionIds: string[];
};

type PlayerAvatar3dState = PlayerAvatar3dData & {
  setAvatar3dConfig: (avatar3dConfig: Avatar3dConfig) => void;
  buyOption: (optionId: string) => void;
};

export const INITIAL_PLAYER_AVATAR_3D_DATA: PlayerAvatar3dData = {
  avatar3dConfig: DEFAULT_AVATAR_3D_CONFIG,
  failure: null,
  isLoaded: SERVER_URL === null,
  ownedOptionIds: [],
};

/** With real data, only the avatar client changes the avatar. */
export const usePlayerAvatar3dStore = create<PlayerAvatar3dState>((set) => ({
  ...INITIAL_PLAYER_AVATAR_3D_DATA,
  setAvatar3dConfig: (avatar3dConfig) => set({ avatar3dConfig: completeAvatar3dConfig(avatar3dConfig) }),
  buyOption: (optionId) =>
    set((state) => (state.ownedOptionIds.includes(optionId) ? state : { ownedOptionIds: [...state.ownedOptionIds, optionId] })),
}));
