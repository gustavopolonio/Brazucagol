"use client";

import { useFrame } from "@react-three/fiber";
import { useRef, type RefObject } from "react";
import * as THREE from "three";

import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { getBallState } from "../ballMotion";
import { SHADOW_HEIGHT, type FieldPoint } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import type { HeldBall } from "./characterPose";
import { usePenaltyPart } from "./penaltyModel";

const SHADOW_SCALE = 0.42;

type BallProps = {
  sequenceRef: RefObject<PenaltySequence>;
  heldBallRef: RefObject<HeldBall>;
  ballSpot: FieldPoint;
  quality: Avatar3dQuality;
};

export function Ball({ sequenceRef, heldBallRef, ballSpot, quality }: Readonly<BallProps>) {
  const ball = usePenaltyPart("ball", quality);
  const ballRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Group>(null);

  useFrame(() => {
    if (!ballRef.current) return;
    const { position, rotation, isHeld } = getBallState(sequenceRef.current, ballSpot);
    if (isHeld) {
      ballRef.current.position.copy(heldBallRef.current.position);
      ballRef.current.quaternion.copy(heldBallRef.current.rotation);
    } else {
      ballRef.current.position.set(position.x, position.y, position.z);
      ballRef.current.rotation.set(0.5 - rotation, 0.4, 0);
    }
    shadowRef.current?.position.set(ballRef.current.position.x, SHADOW_HEIGHT, ballRef.current.position.z);
  });

  return (
    <>
      <group ref={ballRef}>
        <primitive object={ball} position={[0, 0, 0]} />
      </group>
      <group ref={shadowRef} scale={SHADOW_SCALE}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
