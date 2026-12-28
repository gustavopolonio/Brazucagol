"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef, type RefObject } from "react";
import * as THREE from "three";

import type { Avatar3dConfig, Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dModel } from "@/components/avatar3d/Avatar3dModel";
import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { getKickerState, type KickerState } from "../kickerMotions";
import type { KickerAnimationId } from "../penaltyKickTypes";
import { SHADOW_HEIGHT } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import { BoneOverlay, HANGING_REST_ROTATION, STRAIGHT_REST_ROTATION } from "./boneOverlay";
import { disposeSkeletons, separateGeometries } from "./penaltyModel";

type KickingBones = { thigh: BoneOverlay; shin: BoneOverlay; spine: BoneOverlay };

function findKickingBones(avatar: THREE.Object3D): KickingBones | null {
  const [thigh, shin, spine] = ["leg_right", "shin_right", "spine"].map((boneName) => avatar.getObjectByName(boneName));
  if (!thigh || !shin || !spine) return null;
  return { thigh: new BoneOverlay(thigh), shin: new BoneOverlay(shin), spine: new BoneOverlay(spine) };
}

// PLACEHOLDER for the real kick clip (#106): remove this and give the clip to the avatar.
function swingLeg(bones: KickingBones, { thighAngle, kneeAngle, spineAngle, weight }: KickerState["swing"]) {
  bones.thigh.bend(HANGING_REST_ROTATION, -THREE.MathUtils.degToRad(thighAngle), weight);
  bones.shin.bend(STRAIGHT_REST_ROTATION, THREE.MathUtils.degToRad(kneeAngle), weight);
  bones.spine.bend(STRAIGHT_REST_ROTATION, THREE.MathUtils.degToRad(spineAngle), weight);
}

type KickerAvatarProps = {
  sequenceRef: RefObject<PenaltySequence>;
  // The clip only changes with the phase, so it comes from React and not from the ref.
  animation: KickerState["animation"];
  kickerAnimation: KickerAnimationId;
  config: Avatar3dConfig;
  clubKit: Avatar3dKit;
  quality: Avatar3dQuality;
};

export function KickerAvatar({ sequenceRef, animation, kickerAnimation, config, clubKit, quality }: Readonly<KickerAvatarProps>) {
  const avatarRef = useRef<THREE.Group>(null);
  const modelRef = useRef<THREE.Group>(null);
  const bonesRef = useRef<KickingBones | null>(null);

  // Before the first picture. The model is one object for as long as the scene is open, and when this is undone it may
  // already be out of the group, so it is kept here.
  useLayoutEffect(() => {
    const characters = [...(modelRef.current?.children ?? [])];
    const undoSeparations = characters.map(separateGeometries);
    return () => {
      undoSeparations.forEach((undoSeparation) => undoSeparation());
      characters.forEach(disposeSkeletons);
    };
  }, []);

  // Runs after the clips were applied: the hooks of Avatar3dModel, a child, were registered before.
  useFrame(() => {
    const avatar = avatarRef.current;
    if (!avatar) return;
    const state = getKickerState(sequenceRef.current, kickerAnimation);
    avatar.position.set(state.x, 0, state.z);
    avatar.rotation.y = state.turn;
    bonesRef.current ??= findKickingBones(avatar);
    if (bonesRef.current) swingLeg(bonesRef.current, state.swing);
  });

  return (
    <group ref={avatarRef}>
      <group ref={modelRef}>
        <Avatar3dModel animation={animation} clubKit={clubKit} config={config} isCaptain quality={quality} />
      </group>
      <group position={[0, SHADOW_HEIGHT, 0]}>
        <Avatar3dGroundShadow />
      </group>
    </group>
  );
}
