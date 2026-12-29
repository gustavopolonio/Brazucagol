import { create } from "zustand";

import { DEFAULT_AVATAR_3D_CONFIG, type Avatar3dConfig } from "@/components/avatar3d/avatar3dConfig";
import { completeAvatar3dConfig } from "@/components/avatar3d/avatar3dOptions";

type PlayerAvatar3dState = {
  avatar3dConfig: Avatar3dConfig;
  ownedOptionIds: string[];
  setAvatar3dConfig: (avatar3dConfig: Avatar3dConfig) => void;
  buyOption: (optionId: string) => void;
};

export const usePlayerAvatar3dStore = create<PlayerAvatar3dState>((set) => ({
  avatar3dConfig: DEFAULT_AVATAR_3D_CONFIG,
  ownedOptionIds: [],
  setAvatar3dConfig: (avatar3dConfig) => set({ avatar3dConfig: completeAvatar3dConfig(avatar3dConfig) }),
  buyOption: (optionId) =>
    set((state) => (state.ownedOptionIds.includes(optionId) ? state : { ownedOptionIds: [...state.ownedOptionIds, optionId] })),
}));
