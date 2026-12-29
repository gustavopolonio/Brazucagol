import { create } from "zustand";

import type { ManualGoalActionType } from "@/lib/socket-events";

type PenaltySceneState = {
  // The action whose scene is open (the trail has its own one), or null when none is.
  openActionId: ManualGoalActionType | null;
  open: (actionId: ManualGoalActionType) => void;
  close: () => void;
};

export const usePenaltySceneStore = create<PenaltySceneState>((set) => ({
  openActionId: null,
  open: (actionId) => set({ openActionId: actionId }),
  close: () => set({ openActionId: null }),
}));
