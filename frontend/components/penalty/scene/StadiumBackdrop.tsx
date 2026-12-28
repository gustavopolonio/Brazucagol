"use client";

import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { usePenaltyPart } from "./penaltyModel";

/** The stand with its people and the advertising boards. The sky is the background of the page behind the canvas. */
export function StadiumBackdrop({ quality }: Readonly<{ quality: Avatar3dQuality }>) {
  return <primitive object={usePenaltyPart("stadium", quality)} />;
}
