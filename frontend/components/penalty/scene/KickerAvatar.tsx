"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef, type RefObject } from "react";
import * as THREE from "three";

import type { Avatar3dConfig, Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dModel } from "@/components/avatar3d/Avatar3dModel";
import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { getKickerPlace, getKickerPoses, type PenaltyClips } from "../penaltyClips";
import { getKickAngle, type FieldPoint } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import { keepAlwaysDrawn, moveShadow, poseCharacter } from "./characterPose";
import { disposeSkeletons, separateGeometries } from "./penaltyModel";

type KickerAvatarProps = {
  sequenceRef: RefObject<PenaltySequence>;
  clips: PenaltyClips;
  ballSpot: FieldPoint;
  config: Avatar3dConfig;
  clubKit: Avatar3dKit;
  quality: Avatar3dQuality;
};

export function KickerAvatar({ sequenceRef, clips, ballSpot, config, clubKit, quality }: Readonly<KickerAvatarProps>) {
  const avatarRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const shadowRef = useRef<THREE.Group>(null);

  // Before the first picture. The model is one object for as long as the scene is open, and when this is undone it may
  // already be out of the group, so it is kept here.
  useLayoutEffect(() => {
    const character = avatarRef.current?.children[0];
    if (!character) return;
    const undoSeparation = separateGeometries(character);
    const mixer = new THREE.AnimationMixer(character);
    mixerRef.current = mixer;
    keepAlwaysDrawn(character);
    return () => {
      mixerRef.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(character);
      undoSeparation();
      disposeSkeletons(character);
    };
  }, []);

  useFrame(({ clock }) => {
    const avatar = avatarRef.current;
    if (!avatar || !mixerRef.current) return;
    const { x, y, z } = getKickerPlace(sequenceRef.current, clips, ballSpot);
    avatar.position.set(x, y, z);
    poseCharacter(mixerRef.current, getKickerPoses(sequenceRef.current, clips, clock.elapsedTime));
    if (shadowRef.current) moveShadow(shadowRef.current, avatar);
  });

  return (
    <>
      <group ref={avatarRef} rotation-y={Math.PI + getKickAngle(ballSpot)}>
        <Avatar3dModel animation={null} clubKit={clubKit} config={config} isCaptain quality={quality} />
      </group>
      <group ref={shadowRef}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
