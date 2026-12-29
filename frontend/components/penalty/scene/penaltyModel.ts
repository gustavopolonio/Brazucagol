import { useGLTF } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { USES_DRACO } from "@/components/avatar3d/Avatar3dModel";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { fillClipUserData } from "../penaltyClips";

import { createGeometryCopier } from "./geometryCopies";

// Goal, ball, pitch, stadium and goalkeeper (avatar-source/README-penalty-scene.md). Only this scene loads it.
export const PENALTY_MODEL_URL = "/penalty/penalty-scene.glb";
// The clips of the kicker and of the goalkeeper (avatar-source/README-penalty-animations.md). Only this scene loads it.
export const PENALTY_ANIMATIONS_URL = "/penalty/penalty-animations.glb";
// More grass, the places of everybody and the clips of the free kick (avatar-source/README-freekick.md). The penalty does not load them.
export const FREE_KICK_MODEL_URL = "/penalty/freekick-scene.glb";
export const FREE_KICK_ANIMATIONS_URL = "/penalty/freekick-animations.glb";
// See-through: what is behind the net must still be drawn.
const NET_MATERIAL = "goal_net";

export function usePenaltyModel() {
  return useGLTF(PENALTY_MODEL_URL, USES_DRACO);
}

/** The file only has clips and the bones they move: nothing of it is drawn, so there is nothing to release. */
export function usePenaltyAnimations(url: string): THREE.AnimationClip[] {
  const { animations, parser } = useGLTF(url, USES_DRACO);
  return useMemo(() => {
    fillClipUserData(animations, parser.json);
    return animations;
  }, [animations, parser]);
}

export function getPartOfModel(model: THREE.Object3D, name: string): THREE.Object3D {
  const part = model.getObjectByName(name);
  if (!part) throw new Error(`The penalty model has no "${name}"`);
  return part;
}

/** The materials of the file, or cheap ones for weak phones. The unlit ones are already as cheap as they can be. */
function createPartMaterial(source: THREE.Material, quality: Avatar3dQuality): THREE.Material {
  if (source instanceof THREE.MeshStandardMaterial && quality === "low") {
    return new THREE.MeshLambertMaterial({ name: source.name, color: source.color, map: source.map, vertexColors: source.vertexColors });
  }
  const material = source.clone();
  if (material instanceof THREE.MeshBasicMaterial) {
    // They already carry their final colors.
    material.toneMapped = false;
    material.depthWrite = source.name !== NET_MATERIAL;
  }
  return material;
}

export function usePenaltyPart(name: "goal" | "ball" | "pitch" | "stadium", quality: Avatar3dQuality): THREE.Object3D {
  return usePartCopy(usePenaltyModel().scene, name, quality);
}

/** A copy of one part of a model for this scene. It shares the geometries and the pictures with the file. */
export function usePartCopy(scene: THREE.Object3D, name: string, quality: Avatar3dQuality): THREE.Object3D {
  const part = useMemo(() => {
    const copy = getPartOfModel(scene, name).clone();
    copy.traverse((object) => {
      if (object instanceof THREE.Mesh) object.material = createPartMaterial(object.material, quality);
    });
    return copy;
  }, [name, quality, scene]);

  useEffect(() => {
    return () => part.traverse((object) => {
      if (object instanceof THREE.Mesh) object.material.dispose();
    });
  }, [part]);

  return part;
}

/** Frees the bone textures of a copied character. */
export function disposeSkeletons(character: THREE.Object3D) {
  character.traverse((object) => {
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
  });
}

/**
 * Gives a character of the avatar file its own geometries. A closed canvas is only let go when every geometry it drew is
 * disposed, and the ones of the file cannot be: the other avatars of the page draw them. The copies can, because they share
 * no object with the file, only the arrays (geometryCopies.ts). Call it before the first picture; the returned function
 * disposes the copies and puts the geometries of the file back.
 */
export function separateGeometries(character: THREE.Object3D): () => void {
  const separated: { mesh: THREE.Mesh; original: THREE.BufferGeometry }[] = [];
  const copyGeometry = createGeometryCopier();
  character.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    separated.push({ mesh: object, original: object.geometry });
    object.geometry = copyGeometry(object.geometry);
  });
  return () => {
    for (const { mesh, original } of separated) {
      mesh.geometry.dispose();
      mesh.geometry = original;
    }
  };
}

function releaseModel(model: THREE.Object3D) {
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const { map } = object.material as { map?: THREE.Texture | null };
    map?.dispose();
  });
}

/**
 * The file stays in memory for the next time, and every canvas that drew it stays subscribed to it. Releasing it here
 * empties the GPU and lets the closed canvas go. Only this scene draws it (for the avatar file see separateGeometries).
 */
export function ModelRelease({ url }: Readonly<{ url: string }>) {
  const { scene } = useGLTF(url, USES_DRACO);

  useEffect(() => {
    return () => releaseModel(scene);
  }, [scene]);

  return null;
}
