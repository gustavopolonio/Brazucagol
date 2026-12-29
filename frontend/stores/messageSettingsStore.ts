import { create } from "zustand";

import type { MessageCategory } from "@/components/messages/messages-data";

type MessageSettingsState = {
  isFloatingChatEnabled: boolean;
  /** Which tab of the messages screen is open. In the store because the bell of the top bar opens the notifications. */
  pageCategory: MessageCategory;
  setIsFloatingChatEnabled: (isFloatingChatEnabled: boolean) => void;
  setPageCategory: (pageCategory: MessageCategory) => void;
  setShowChatBackground: (showChatBackground: boolean) => void;
  showChatBackground: boolean;
};

export const useMessageSettingsStore = create<MessageSettingsState>((set) => ({
  isFloatingChatEnabled: true,
  pageCategory: "private",
  setIsFloatingChatEnabled: (isFloatingChatEnabled) => set({ isFloatingChatEnabled }),
  setPageCategory: (pageCategory) => set({ pageCategory }),
  setShowChatBackground: (showChatBackground) => set({ showChatBackground }),
  showChatBackground: true,
}));
