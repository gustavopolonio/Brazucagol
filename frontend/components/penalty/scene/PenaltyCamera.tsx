"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import * as THREE from "three";

import type { Avatar3dFoot } from "@/components/avatar3d/avatar3dConfig";

import { getPenaltyFraming } from "../penaltyFraming";

/** Frames the kicker and the whole goal in any proportion of the screen. */
export function PenaltyCamera({ dominantFoot }: Readonly<{ dominantFoot: Avatar3dFoot }>) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || size.height === 0) return;
    const { position, target, fieldOfView } = getPenaltyFraming(size.width / size.height, dominantFoot);
    camera.position.set(position.x, position.y, position.z);
    camera.lookAt(target.x, target.y, target.z);
    // The camera belongs to the canvas: it is made to be changed.
    camera.setFocalLength(camera.getFilmHeight() / 2 / Math.tan(THREE.MathUtils.degToRad(fieldOfView / 2)));
    invalidate();
  }, [camera, dominantFoot, invalidate, size]);

  return null;
}
