"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";

import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";

import { getWallPlayerColors, type WallKit, type WallPlayerLook } from "../goalkeeperKit";
import type { WallPlayer as WallPlayerData } from "../kickStage";
import { getWallPlayerPoses, type PenaltyClips } from "../penaltyClips";
import type { PenaltySequence } from "../penaltySequence";

import { moveShadow, poseCharacter } from "./characterPose";
import { useGoalkeeperCharacter } from "./goalkeeperCharacter";

type WallPlayerProps = {
  sequenceRef: RefObject<PenaltySequence>;
  clips: PenaltyClips;
  player: WallPlayerData;
  // How far he is turned to face the ball, in radians.
  turnAngle: number;
  kit: WallKit;
  look: WallPlayerLook;
};

/** One of the wall: a copy of the goalkeeper, who is already downloaded, dressed as another player of the rival. */
export function WallPlayer({ sequenceRef, clips, player, turnAngle, kit, look }: Readonly<WallPlayerProps>) {
  const colors = useMemo(() => getWallPlayerColors(kit, look), [kit, look]);
  const { character, mixerRef } = useGoalkeeperCharacter(colors, look.shirtNumber);
  const shadowRef = useRef<THREE.Group>(null);
  const { x, y, z } = player.place;

  useFrame(({ clock }) => {
    if (!mixerRef.current) return;
    poseCharacter(mixerRef.current, getWallPlayerPoses(sequenceRef.current, clips, player, clock.elapsedTime));
    if (shadowRef.current) moveShadow(shadowRef.current, character);
  });

  return (
    <>
      <primitive object={character} position={[x, y, z]} rotation-y={turnAngle} />
      <group ref={shadowRef}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
