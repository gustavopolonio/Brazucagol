import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

import { createAvatar3dMaterial, isAvatar3dMaterial, updateLipColor, type Avatar3dMaterial } from "@/components/avatar3d/avatar3dMaterials";
import { createShirtNumberTexture } from "@/components/avatar3d/avatar3dTextures";

import { keepAlwaysDrawn } from "./characterPose";
import { disposeSkeletons, getPartOfModel, usePenaltyModel } from "./penaltyModel";

const NUMBER_MATERIAL = "number";
const SHIRT_NUMBER_NAME = "Shirt_number";

/** The number on the chest and the one on the back are one mesh, but no shirt of the game has a number on the chest. */
function removeChestNumber(geometry: THREE.BufferGeometry) {
  // Every copy shares the geometry.
  if (!geometry.index || geometry.userData.hasNoChestNumber) return;
  geometry.userData.hasNoChestNumber = true;
  geometry.computeBoundingBox();
  const middle = geometry.boundingBox!.getCenter(new THREE.Vector3()).z;
  const { position } = geometry.attributes;
  const vertexIndexes = Array.from(geometry.index.array);
  // Three vertices make a triangle: they are all on the same side.
  geometry.setIndex(vertexIndexes.filter((_, index) => position.getZ(vertexIndexes[index - (index % 3)]) < middle));
}

/**
 * A copy of the goalkeeper with the avatar's materials. Far from the camera nobody sees the details of the cloth, so they
 * are always the cheap ones. The colors that nobody changes come from the file. The geometries are the ones of the file,
 * which only this scene draws: ModelRelease frees them once for all the copies.
 */
function createCharacter(model: THREE.Object3D): THREE.Object3D {
  const character = cloneSkeleton(getPartOfModel(model, "goalkeeper"));
  character.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    if (object.name === SHIRT_NUMBER_NAME) removeChestNumber(object.geometry);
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

function forEachMaterial(character: THREE.Object3D, change: (material: Avatar3dMaterial) => void) {
  character.traverse((object) => {
    if (object instanceof THREE.Mesh && isAvatar3dMaterial(object.material)) change(object.material);
  });
}

type GoalkeeperCharacter = { character: THREE.Object3D; mixerRef: RefObject<THREE.AnimationMixer | null> };

/** `colors` by the names of the materials. Without a `shirtNumber` he has the number of the file. */
export function useGoalkeeperCharacter(colors: Record<string, string>, shirtNumber: number | null = null): GoalkeeperCharacter {
  const { scene } = usePenaltyModel();
  const character = useMemo(() => createCharacter(scene), [scene]);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  useEffect(() => {
    return () => {
      disposeSkeletons(character);
      character.traverse((object) => {
        if (object instanceof THREE.Mesh) object.material.dispose();
      });
    };
  }, [character]);

  useEffect(() => {
    forEachMaterial(character, (material) => {
      const color = colors[material.name];
      if (color) material.color.set(color);
    });
  }, [character, colors]);

  useEffect(() => {
    if (shirtNumber === null) return undefined;
    const numberTexture = createShirtNumberTexture(shirtNumber, "#ffffff");
    forEachMaterial(character, (material) => {
      if (material.name === NUMBER_MATERIAL) material.map = numberTexture;
    });
    return () => numberTexture?.dispose();
  }, [character, shirtNumber]);

  useLayoutEffect(() => {
    const mixer = new THREE.AnimationMixer(character);
    mixerRef.current = mixer;
    return () => {
      mixerRef.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(character);
    };
  }, [character]);

  return { character, mixerRef };
}
