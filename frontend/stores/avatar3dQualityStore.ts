import { create } from "zustand";

// "low" is for weak phones: simple materials, fewer lights, no shadows and fewer pixels.
export type Avatar3dQuality = "high" | "low";

const WEAK_DEVICE_CORES = 4;
const WEAK_DEVICE_MEMORY_GIGABYTES = 4;

function detectQuality(): Avatar3dQuality {
  if (typeof window === "undefined") return "high";
  // Only Chromium browsers tell the memory.
  const { hardwareConcurrency, deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  const hasFewCores = hardwareConcurrency > 0 && hardwareConcurrency <= WEAK_DEVICE_CORES;
  const hasLittleMemory = deviceMemory !== undefined && deviceMemory <= WEAK_DEVICE_MEMORY_GIGABYTES;
  return hasFewCores || hasLittleMemory ? "low" : "high";
}

type Avatar3dQualityState = {
  quality: Avatar3dQuality;
  // Called when the avatar runs slowly. It stays low until the page is reloaded, so it never switches back and forth.
  lowerQuality: () => void;
};

export const useAvatar3dQualityStore = create<Avatar3dQualityState>((set) => ({
  quality: detectQuality(),
  lowerQuality: () => set({ quality: "low" }),
}));
