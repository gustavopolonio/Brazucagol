"use client";

import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

import { createAvatar3dMaterial, isAvatar3dMaterial, updateLipColor } from "@/components/avatar3d/avatar3dMaterials";
import { AVATAR_3D_MODEL_URL, USES_DRACO } from "@/components/avatar3d/Avatar3dModel";
import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";

import { getGoalkeeperKitColors, type GoalkeeperKit } from "../goalkeeperKit";
import { getGoalkeeperState, type GoalkeeperState } from "../goalkeeperMotions";
import { SHADOW_HEIGHT } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import { BoneOverlay, HANGING_REST_ROTATION, STRAIGHT_REST_ROTATION } from "./boneOverlay";
import { disposeSkeletons, getPartOfModel, usePenaltyModel } from "./penaltyModel";

const SIDES = [
  { name: "left", outwards: 1 },
  { name: "right", outwards: -1 },
];
const THIGH_LENGTH = 0.275;
const SHIN_LENGTH = 0.41;
const WAITING_CLIP = "idle";

/**
 * A copy of the goalkeeper with the avatar's materials. Far from the camera nobody sees the details of the cloth, so they
 * are always the cheap ones. The colors that do not belong to the kit come from the file.
 */
function createGoalkeeper(model: THREE.Object3D): THREE.Object3D {
  const character = cloneSkeleton(getPartOfModel(model, "goalkeeper"));
  character.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    const { name, color, map } = object.material;
    const material = createAvatar3dMaterial(name, object.name, object.geometry.hasAttribute("color"), "low");
    material.color.copy(color);
    material.map = map;
    updateLipColor(material);
    object.material = material;
  });
  return character;
}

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

export function Goalkeeper({ sequenceRef, kit }: Readonly<GoalkeeperProps>) {
  const { scene } = usePenaltyModel();
  // He has the skeleton of the avatar, so its clips move him too.
  const { animations } = useGLTF(AVATAR_3D_MODEL_URL, USES_DRACO);
  const character = useMemo(() => createGoalkeeper(scene), [scene]);
  const { actions } = useAnimations(animations, character);
  const bodyRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Group>(null);
  const limbsRef = useRef<LimbBones[] | null>(null);

  useEffect(() => {
    return () => {
      disposeSkeletons(character);
      character.traverse((object) => {
        if (object instanceof THREE.Mesh) object.material.dispose();
      });
    };
  }, [character]);

  useEffect(() => {
    const kitColors = getGoalkeeperKitColors(kit);
    character.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !isAvatar3dMaterial(object.material)) return;
      const kitColor = kitColors[object.material.name];
      if (kitColor) object.material.color.set(kitColor);
    });
  }, [character, kit]);

  // Until his own waiting clip exists (#106).
  useEffect(() => {
    actions[WAITING_CLIP]?.play();
  }, [actions]);

  // Runs after the clip was applied: useAnimations was registered before.
  useFrame(({ clock }) => {
    const body = bodyRef.current;
    if (!body) return;
    const state = getGoalkeeperState(sequenceRef.current, clock.elapsedTime);
    const crouchDrop = (THIGH_LENGTH + SHIN_LENGTH) * (1 - Math.cos(state.crouchAngle));
    body.position.set(state.position.x, state.position.y - crouchDrop, state.position.z);
    body.rotation.z = -state.tilt;
    // The shadow stays on the grass, under the middle of the body.
    const lying = Math.abs(Math.sin(state.tilt));
    shadowRef.current?.position.set(state.position.x + Math.sin(state.tilt) * 0.9, SHADOW_HEIGHT, state.position.z);
    shadowRef.current?.scale.set(1 + lying, 1, 1);
    limbsRef.current ??= findLimbBones(character);
    poseLimbs(limbsRef.current, state);
  });

  return (
    <>
      <group ref={bodyRef}>
        <primitive object={character} position={[0, 0, 0]} />
      </group>
      <group ref={shadowRef}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
