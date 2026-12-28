import { useGLTF } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { AVATAR_3D_MODEL_URL, USES_DRACO } from "@/components/avatar3d/Avatar3dModel";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

// Goal, ball, pitch, stadium and goalkeeper (avatar-source/README-penalty-scene.md). Only this scene loads it.
const PENALTY_MODEL_URL = "/penalty/penalty-scene.glb";
// See-through: what is behind the net must still be drawn.
const NET_MATERIAL = "goal_net";

export function usePenaltyModel() {
  return useGLTF(PENALTY_MODEL_URL, USES_DRACO);
}

/** Forgets a download that failed, so that the next opening tries again. */
export function forgetPenaltyModel() {
  useGLTF.clear(PENALTY_MODEL_URL);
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

/** A copy of one part of the model for this scene. It shares the geometries and the pictures with the file. */
export function usePenaltyPart(name: "goal" | "ball" | "pitch" | "stadium", quality: Avatar3dQuality): THREE.Object3D {
  const { scene } = usePenaltyModel();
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

function releaseModel(model: THREE.Object3D) {
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const { map } = object.material as { map?: THREE.Texture | null };
    map?.dispose();
  });
}

/**
 * Both files stay in memory for the next time, and every canvas that drew them stays subscribed to them. Releasing them
 * here empties the GPU and lets the closed canvas go; the other avatars send theirs to the GPU again by themselves.
 */
export function ModelRelease() {
  const { scene: penaltyModel } = usePenaltyModel();
  const { scene: avatarModel } = useGLTF(AVATAR_3D_MODEL_URL, USES_DRACO);

  useEffect(() => {
    return () => [penaltyModel, avatarModel].forEach(releaseModel);
  }, [avatarModel, penaltyModel]);

  return null;
}
