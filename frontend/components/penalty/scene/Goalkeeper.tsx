"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";

import { Avatar3dModel } from "@/components/avatar3d/Avatar3dModel";
import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";

import { createGoalkeeperAvatarKit, GOALKEEPER_AVATAR_CONFIG, type GoalkeeperKit } from "../goalkeeperKit";
import { getGoalkeeperState, type GoalkeeperState } from "../goalkeeperMotions";
import type { PenaltySequence } from "../penaltySequence";

import { BoneOverlay, HANGING_REST_ROTATION, STRAIGHT_REST_ROTATION } from "./boneOverlay";

const SIDES = [
  { name: "left", outwards: 1 },
  { name: "right", outwards: -1 },
];
const THIGH_LENGTH = 0.275;
const SHIN_LENGTH = 0.41;
const GLOVE_RADIUS = 0.085;
const GLOVE_SCALE = new THREE.Vector3(0.75, 1.2, 0.8);
const GLOVE_DISTANCE = 0.075;

type LimbBones = { outwards: number; arm: BoneOverlay; forearm: BoneOverlay; thigh: BoneOverlay; shin: BoneOverlay; foot: BoneOverlay };

function findLimbBones(avatar: THREE.Object3D): LimbBones[] {
  return SIDES.flatMap(({ name, outwards }) => {
    const bones = ["arm", "forearm", "leg", "shin", "foot"].map((boneName) => avatar.getObjectByName(`${boneName}_${name}`));
    if (bones.some((bone) => bone === undefined)) return [];
    const [arm, forearm, thigh, shin, foot] = bones.map((bone) => new BoneOverlay(bone as THREE.Object3D));
    return [{ outwards, arm, forearm, thigh, shin, foot }];
  });
}

// PLACEHOLDER for the real clips of the goalkeeper (#106).
function poseLimbs(limbs: LimbBones[], { armDirection, crouchAngle }: GoalkeeperState) {
  const [armOutwards, armUp, armForwards] = armDirection;
  for (const { outwards, arm, forearm, thigh, shin, foot } of limbs) {
    arm.point(outwards * armOutwards, armUp, armForwards, 1);
    forearm.bend(STRAIGHT_REST_ROTATION, 0, 1);
    thigh.bend(HANGING_REST_ROTATION, -crouchAngle, 1);
    shin.bend(STRAIGHT_REST_ROTATION, crouchAngle * 2, 1);
    foot.bend(STRAIGHT_REST_ROTATION, -crouchAngle, 1);
  }
}

type GoalkeeperProps = {
  sequenceRef: RefObject<PenaltySequence>;
  kit: GoalkeeperKit;
};

// PLACEHOLDER: a second avatar until the goalkeeper's own model exists (#105).
export function Goalkeeper({ sequenceRef, kit }: Readonly<GoalkeeperProps>) {
  const bodyRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Group>(null);
  const limbsRef = useRef<LimbBones[] | null>(null);
  const avatarKit = useMemo(() => createGoalkeeperAvatarKit(kit), [kit]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const geometry = new THREE.SphereGeometry(GLOVE_RADIUS, 12, 10);
    const material = new THREE.MeshLambertMaterial({ color: kit.gloveColor });
    const gloves = SIDES.flatMap(({ name }) => {
      const hand = body.getObjectByName(`hand_${name}`);
      if (!hand) return [];
      const glove = new THREE.Mesh(geometry, material);
      glove.position.y = GLOVE_DISTANCE;
      glove.scale.copy(GLOVE_SCALE);
      hand.add(glove);
      return [glove];
    });
    return () => {
      gloves.forEach((glove) => glove.removeFromParent());
      geometry.dispose();
      material.dispose();
    };
  }, [kit.gloveColor]);

  useFrame(({ clock }) => {
    const body = bodyRef.current;
    if (!body) return;
    const state = getGoalkeeperState(sequenceRef.current, clock.elapsedTime);
    const crouchDrop = (THIGH_LENGTH + SHIN_LENGTH) * (1 - Math.cos(state.crouchAngle));
    body.position.set(state.position.x, state.position.y - crouchDrop, state.position.z);
    body.rotation.z = -state.tilt;
    // The shadow stays on the grass, under the middle of the body.
    const lying = Math.abs(Math.sin(state.tilt));
    shadowRef.current?.position.set(state.position.x + Math.sin(state.tilt) * 0.9, 0, state.position.z);
    shadowRef.current?.scale.set(1 + lying, 1, 1);
    limbsRef.current ??= findLimbBones(body);
    poseLimbs(limbsRef.current, state);
  });

  return (
    <>
      <group ref={bodyRef}>
        {/* Far from the camera nobody sees the details of the cloth, so he always uses the cheap materials. */}
        <Avatar3dModel animation="idle" clubKit={avatarKit} config={GOALKEEPER_AVATAR_CONFIG} isCaptain={false} quality="low" />
      </group>
      <group ref={shadowRef}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
