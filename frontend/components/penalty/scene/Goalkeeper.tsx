"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

import { createAvatar3dMaterial, isAvatar3dMaterial, updateLipColor } from "@/components/avatar3d/avatar3dMaterials";
import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";

import { getGoalkeeperKitColors, type GoalkeeperKit } from "../goalkeeperKit";
import { getGoalkeeperPoses, type PenaltyClips } from "../penaltyClips";
import { GOALKEEPER_Z } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import { keepAlwaysDrawn, moveHeldBall, moveShadow, poseCharacter, type HeldBall } from "./characterPose";
import { disposeSkeletons, getPartOfModel, usePenaltyModel } from "./penaltyModel";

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
  keepAlwaysDrawn(character);
  return character;
}

type GoalkeeperProps = {
  sequenceRef: RefObject<PenaltySequence>;
  // Written at every frame. The ball reads it, so it has to be mounted after the goalkeeper.
  heldBallRef: RefObject<HeldBall>;
  clips: PenaltyClips;
  kit: GoalkeeperKit;
};

export function Goalkeeper({ sequenceRef, heldBallRef, clips, kit }: Readonly<GoalkeeperProps>) {
  const { scene } = usePenaltyModel();
  const character = useMemo(() => createGoalkeeper(scene), [scene]);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const shadowRef = useRef<THREE.Group>(null);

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

  useLayoutEffect(() => {
    const mixer = new THREE.AnimationMixer(character);
    mixerRef.current = mixer;
    return () => {
      mixerRef.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(character);
    };
  }, [character]);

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
