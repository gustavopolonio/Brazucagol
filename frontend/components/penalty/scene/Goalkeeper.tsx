"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";

import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";

import { pickGuessSide } from "../goalkeeperGuess";
import { getGoalkeeperKitColors, type GoalkeeperKit } from "../goalkeeperKit";
import { getGoalkeeperPoses, getGoalkeeperTurnAngle, type PenaltyClips } from "../penaltyClips";
import { GOALKEEPER_Z, type FieldPoint } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import { moveHeldBall, moveShadow, poseCharacter, type HeldBall } from "./characterPose";
import { useGoalkeeperCharacter } from "./goalkeeperCharacter";

type GoalkeeperProps = {
  sequenceRef: RefObject<PenaltySequence>;
  // Written at every frame. The ball reads it, so it has to be mounted after the goalkeeper.
  heldBallRef: RefObject<HeldBall>;
  clips: PenaltyClips;
  ballSpot: FieldPoint;
  kit: GoalkeeperKit;
};

export function Goalkeeper({ sequenceRef, heldBallRef, clips, ballSpot, kit }: Readonly<GoalkeeperProps>) {
  const colors = useMemo(() => getGoalkeeperKitColors(kit), [kit]);
  const { character, mixerRef } = useGoalkeeperCharacter(colors);
  const placeRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Group>(null);
  // Once: every kick opens the scene again.
  const [guessSide] = useState(() => pickGuessSide());

  useFrame(({ clock }) => {
    if (!mixerRef.current || !placeRef.current) return;
    placeRef.current.rotation.y = getGoalkeeperTurnAngle(sequenceRef.current, clips, ballSpot, guessSide);
    const poses = getGoalkeeperPoses(sequenceRef.current, clips, clock.elapsedTime, guessSide);
    poseCharacter(mixerRef.current, poses);
    moveHeldBall(heldBallRef.current, character, poses[poses.length - 1].clip);
    if (shadowRef.current) moveShadow(shadowRef.current, character);
  });

  return (
    <>
      <group position={[0, 0, GOALKEEPER_Z]} ref={placeRef}>
        <primitive object={character} position={[0, 0, 0]} />
      </group>
      <group ref={shadowRef}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
