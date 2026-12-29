"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import * as THREE from "three";

import type { Avatar3dFoot } from "@/components/avatar3d/avatar3dConfig";

import { getPenaltyFraming, type FramingPresets } from "../penaltyFraming";

/** Frames the kicker and the whole goal in any proportion of the screen. */
export function PenaltyCamera({ dominantFoot, presets }: Readonly<{ dominantFoot: Avatar3dFoot; presets: FramingPresets }>) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || size.height === 0) return;
    const { position, target, fieldOfView } = getPenaltyFraming(size.width / size.height, dominantFoot, presets);
    camera.position.set(position.x, position.y, position.z);
    camera.lookAt(target.x, target.y, target.z);
    // The camera belongs to the canvas: it is made to be changed.
    camera.setFocalLength(camera.getFilmHeight() / 2 / Math.tan(THREE.MathUtils.degToRad(fieldOfView / 2)));
    invalidate();
  }, [camera, dominantFoot, invalidate, presets, size]);

  return null;
}
