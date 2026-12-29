"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";

import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";

import { getGoalkeeperKitColors, type GoalkeeperKit } from "../goalkeeperKit";
import { getGoalkeeperPoses, type PenaltyClips } from "../penaltyClips";
import { GOALKEEPER_Z } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import { moveHeldBall, moveShadow, poseCharacter, type HeldBall } from "./characterPose";
import { useGoalkeeperCharacter } from "./goalkeeperCharacter";

type GoalkeeperProps = {
  sequenceRef: RefObject<PenaltySequence>;
  // Written at every frame. The ball reads it, so it has to be mounted after the goalkeeper.
  heldBallRef: RefObject<HeldBall>;
  clips: PenaltyClips;
  kit: GoalkeeperKit;
};

export function Goalkeeper({ sequenceRef, heldBallRef, clips, kit }: Readonly<GoalkeeperProps>) {
  const colors = useMemo(() => getGoalkeeperKitColors(kit), [kit]);
  const { character, mixerRef } = useGoalkeeperCharacter(colors);
  const shadowRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!mixerRef.current) return;
    const poses = getGoalkeeperPoses(sequenceRef.current, clips, clock.elapsedTime);
    poseCharacter(mixerRef.current, poses);
    moveHeldBall(heldBallRef.current, character, poses[poses.length - 1].clip);
    if (shadowRef.current) moveShadow(shadowRef.current, character);
  });

  return (
    <>
      <primitive object={character} position={[0, 0, GOALKEEPER_Z]} />
      <group ref={shadowRef}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
