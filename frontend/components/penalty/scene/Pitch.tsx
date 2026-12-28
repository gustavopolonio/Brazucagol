"use client";

import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { usePenaltyPart } from "./penaltyModel";

export function Pitch({ quality }: Readonly<{ quality: Avatar3dQuality }>) {
  return <primitive object={usePenaltyPart("pitch", quality)} />;
}
