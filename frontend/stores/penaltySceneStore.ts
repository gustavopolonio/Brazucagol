import { create } from "zustand";

import type { KickActionId } from "@/components/penalty/penaltyKickTypes";

type PenaltySceneState = {
  // What the player is taking in the scene, or null when it is closed.
  openActionId: KickActionId | null;
  open: (actionId: KickActionId) => void;
  close: () => void;
};

export const usePenaltySceneStore = create<PenaltySceneState>((set) => ({
  openActionId: null,
  open: (actionId) => set({ openActionId: actionId }),
  close: () => set({ openActionId: null }),
}));
