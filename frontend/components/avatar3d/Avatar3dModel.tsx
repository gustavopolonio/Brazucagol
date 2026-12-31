"use client";

import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

import type { ShirtPattern } from "@/lib/club-kit";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import type { Avatar3dAnimation, Avatar3dConfig, Avatar3dKit } from "./avatar3dConfig";
import { createAvatar3dMaterial, isAvatar3dMaterial, updateLipColor, updateShirtPrint } from "./avatar3dMaterials";
import { createPatternTexture, createShirtNumberTexture, separateSleeves, TEXTURE_ANISOTROPY } from "./avatar3dTextures";
import { useCrestPicture } from "./useCrestPicture";

export const AVATAR_3D_MODEL_URL = "/avatar/avatar.glb";
// The model is packed with meshopt. drei would prepare the Draco decoder too, which comes from an external server.
export const USES_DRACO = false;

// The build also changes the face a little, on top of the cheeks the player chose.
const BUILD_MORPHS: Record<Avatar3dConfig["build"], Record<string, number>> = {
  lean: { build_lean: 1, cheeks_thin: 0.35 },
  medium: {},
  fat: { build_fat: 1, cheeks_full: 0.35 },
};
// The torso and the arms change with morph targets; legs and head change by scaling their bones (Y runs along the bone).
// No clip changes the size of these bones.
const BUILD_BONE_SCALES: Record<Avatar3dConfig["build"], Record<string, [number, number, number]>> = {
  lean: { leg: [0.92, 1, 0.92], head: [0.96, 1, 0.98] },
  medium: { leg: [1, 1, 1], head: [1, 1, 1] },
  fat: { leg: [1.1, 1, 1.1], head: [1.03, 1, 1.02] },
};

// The arms hang beside the hips and the belly, so every build has its own version of that clip.
const BUILD_IDLE_CLIPS: Record<Avatar3dConfig["build"], string> = { lean: "idle_lean", medium: "idle", fat: "idle_fat" };
// How fast one animation turns into the next: 95% after a third of a second.
const TRANSITION_SPEED = 14;
const SMALLEST_WEIGHT = 0.001;
// Celebrating he smiles with the mouth he has and his pupils get smaller (a morph target of the lips, the beard and the eyes),
// and the shadow of his hands does not darken his eyes. All of it comes and goes along with the hands (seconds of the clip).
const CELEBRATION_CLIP = "celebrate";
const CELEBRATION_MORPH = "celebrating";
const HANDS_ARRIVE = [0.25, 0.65] as const;
const HANDS_LEAVE = [2.1, 2.7] as const;
// Without any shadow the eyes would seem to glow in the dark of the hands.
const STRONGEST_SHADOW_RELIEF = 0.9;

function isIdleAction(action: THREE.AnimationAction): boolean {
  return action.getClip().name.startsWith("idle");
}

/** How much of the face of the celebration he shows: 0 to 1. */
function getCelebrationAmount(celebration: THREE.AnimationAction | null | undefined): number {
  if (!celebration?.isRunning()) return 0;
  const arrived = THREE.MathUtils.smoothstep(celebration.time, ...HANDS_ARRIVE);
  const left = THREE.MathUtils.smoothstep(celebration.time, ...HANDS_LEAVE);
  return (arrived - left) * celebration.getEffectiveWeight();
}

// Parts that do not have the color of their material. The keys are the start of the name of the mesh.
function getPartColors({ shirt, shorts }: Avatar3dKit): [string, string][] {
  return [
    ["SleeveCloth", shirt.sleeveColor],
    ["SleeveCuff", shirt.cuffColor],
    ["ShortsTrimSide", shorts.sideColor],
  ];
}

// The model has a number on the chest too, but no kit of the game does.
const CHEST_NUMBER_PREFIX = "CollarNumberFront";
const SHORTS_NUMBER_PREFIX = "ShortsNumber";

/** "#ffffff" shows the texture of a pattern with its own colors. */
function getPatternColor(pattern: ShirtPattern): string {
  return pattern.type === "solid" ? pattern.color : "#ffffff";
}

function getMaterialColors(config: Avatar3dConfig, { shirt, shorts, socks }: Avatar3dKit): Record<string, string> {
  return {
    skin: config.skinColor,
    hair: config.hairColor,
    hair_fade: config.hairColor,
    beard: config.beardColor,
    beard_fade: config.beardColor,
    brow: config.beardColor,
    iris: config.eyeColor,
    eye_white: "#fbfbff",
    pupil: "#050508",
    mouth: "#8a3a34",
    boot: config.bootColor,
    boot_accent: config.bootAccentColor,
    boot_lace: config.bootAccentColor,
    boot_sole: "#ececec",
    shirt: getPatternColor(shirt.pattern),
    shirt_trim: shirt.collarColor,
    shorts: getPatternColor(shorts.pattern),
    shorts_trim: shorts.hemColor,
    sock: socks.color,
    sock_band: socks.bandColor,
    guard: config.guardColor,
    armband: "#f2d81a",
    crest: "#f2c21a",
    crest_detail: "#157a3c",
  };
}

function createCrestTexture(crest: HTMLCanvasElement | null) {
  if (!crest) return null;
  const texture = new THREE.CanvasTexture(crest);
  // Without it the transparent pixels, which are black, would darken the outline of the crest.
  texture.premultiplyAlpha = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = TEXTURE_ANISOTROPY;
  return texture;
}

function isOptionVisible(slot: string, option: string, config: Avatar3dConfig, isCaptain: boolean): boolean {
  switch (slot) {
  case "hair":
    return option === config.hairId;
  case "eyes":
    return option === config.eyesId;
  case "eyebrows":
    return option === config.eyebrowId;
  case "nose":
    return option === config.noseId;
  case "ears":
    return option === config.earsId;
  case "mouth":
    return option === config.mouthId;
  case "beard":
    return option === config.beardId;
  case "shirt":
    return option === config.shirtId;
  case "socks":
    return option === config.sockLengthId;
  case "boots":
    return option === config.bootId;
  case "armband":
    return isCaptain;
  default:
    return true;
  }
}

type Avatar3dModelProps = {
  config: Avatar3dConfig;
  clubKit: Avatar3dKit;
  isCaptain: boolean;
  // null = whoever draws the model moves it (the penalty has clips of its own).
  animation: Avatar3dAnimation | null;
  // Read once, when the model mounts.
  quality: Avatar3dQuality;
};

export function Avatar3dModel({ config, clubKit: givenKit, isCaptain, animation, quality }: Avatar3dModelProps) {
  const loadedModel = useGLTF(AVATAR_3D_MODEL_URL, USES_DRACO);
  const clonedScene = useMemo(() => cloneSkeleton(loadedModel.scene), [loadedModel.scene]);
  const { actions } = useAnimations(loadedModel.animations, clonedScene);
  const currentActionRef = useRef<THREE.AnimationAction | null>(null);
  const celebrationFaceRef = useRef<((amount: number) => void)[]>([]);
  const leadingWeightsRef = useRef(new Map<THREE.AnimationAction, number>());
  const clipName = animation === "idle" ? BUILD_IDLE_CLIPS[config.build] : animation;

  // A text, so that a profile that is loaded again with the same kit does not paint everything again.
  const kitText = JSON.stringify(givenKit);
  const clubKit = useMemo(() => JSON.parse(kitText) as Avatar3dKit, [kitText]);
  const { crest } = useCrestPicture(clubKit.crestUrl);
  const shirtTexture = useMemo(() => createPatternTexture(clubKit.shirt.pattern), [clubKit]);
  const shortsTexture = useMemo(() => createPatternTexture(clubKit.shorts.pattern), [clubKit]);
  const crestTexture = useMemo(() => createCrestTexture(crest), [crest]);
  const { numberColor, numberOutlineColor } = clubKit.shirt;
  const backNumberTexture = useMemo(
    () => createShirtNumberTexture(config.shirtNumber, numberColor, numberOutlineColor),
    [config.shirtNumber, numberColor, numberOutlineColor],
  );
  const shortsNumberTexture = useMemo(
    () => createShirtNumberTexture(config.shirtNumber, clubKit.shorts.numberColor),
    [config.shirtNumber, clubKit.shorts.numberColor],
  );

  // Replace the exported materials with the game's own (skin, cloth, wet eyes) (once).
  useEffect(() => {
    clonedScene.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.userData.materialKey) return;
      // The locks of hair come without normals: that makes the file a fifth smaller.
      if (!object.geometry.hasAttribute("normal")) object.geometry.computeVertexNormals();
      const sourceMaterial = object.material as THREE.Material;
      object.userData.materialKey = sourceMaterial.name;
      if (sourceMaterial.name === "shirt") separateSleeves(object.geometry);
      const material = createAvatar3dMaterial(sourceMaterial.name, object.name, object.geometry.hasAttribute("color"), quality);
      object.material = material;
      object.castShadow = !material.transparent;
      object.receiveShadow = true;
    });
  }, [clonedScene, quality]);

  // Free what this component created when it unmounts.
  useEffect(() => {
    return () => {
      clonedScene.traverse((object) => {
        if (object instanceof THREE.Mesh && isAvatar3dMaterial(object.material)) {
          object.material.dispose();
        }
      });
    };
  }, [clonedScene]);

  useEffect(() => {
    return () => shirtTexture?.dispose();
  }, [shirtTexture]);

  useEffect(() => {
    return () => shortsTexture?.dispose();
  }, [shortsTexture]);

  useEffect(() => {
    return () => crestTexture?.dispose();
  }, [crestTexture]);

  useEffect(() => {
    return () => backNumberTexture?.dispose();
  }, [backNumberTexture]);

  useEffect(() => {
    return () => shortsNumberTexture?.dispose();
  }, [shortsNumberTexture]);

  useEffect(() => {
    const colors = getMaterialColors(config, clubKit);
    const partColors = getPartColors(clubKit);
    // The textures already carry their colors.
    const textures: Record<string, THREE.Texture | null> = { shirt: shirtTexture, shorts: shortsTexture, number: backNumberTexture };
    const buildMorphs = BUILD_MORPHS[config.build];
    clonedScene.traverse((object) => {
      if (object instanceof THREE.Bone) {
        const boneScale = BUILD_BONE_SCALES[config.build][object.name.split("_")[0]];
        if (boneScale) object.scale.set(...boneScale);
        return;
      }
      if (!(object instanceof THREE.Mesh)) return;
      const { slot, option, materialKey } = object.userData as { slot?: string; option?: string; materialKey?: string };
      if (slot && option) object.visible = isOptionVisible(slot, option, config, isCaptain);
      if (materialKey && isAvatar3dMaterial(object.material)) {
        const [, partColor] = partColors.find(([partName]) => object.name.startsWith(partName)) ?? [];
        const isPlainSleeve = materialKey === "shirt" && partColor !== undefined;
        const isShortsNumber = object.name.startsWith(SHORTS_NUMBER_PREFIX);
        const partTexture = isShortsNumber ? shortsNumberTexture : (textures[materialKey] ?? null);
        const texture = isPlainSleeve ? null : partTexture;
        object.material.color.set(partColor ?? colors[materialKey] ?? "#ffffff");
        updateLipColor(object.material);
        updateShirtPrint(object.material, clubKit.shirt, crestTexture);
        if (materialKey === "crest" || materialKey === "crest_detail") object.visible = clubKit.crestUrl === undefined;
        if (object.name.startsWith(CHEST_NUMBER_PREFIX)) object.visible = false;
        if (object.material.map !== texture) {
          object.material.map = texture;
          object.material.needsUpdate = true;
        }
      }
      if (object.morphTargetDictionary && object.morphTargetInfluences) {
        for (const [morphName, morphIndex] of Object.entries(object.morphTargetDictionary)) {
          if (morphName === CELEBRATION_MORPH) continue; // moves with the animation
          object.morphTargetInfluences[morphIndex] = (buildMorphs[morphName] ?? 0) + (morphName === config.cheeksId ? 1 : 0);
        }
      }
    });
  }, [clonedScene, clubKit, config, crestTexture, isCaptain, backNumberTexture, shirtTexture, shortsNumberTexture, shortsTexture]);

  useEffect(() => {
    const action = clipName === null ? null : actions[clipName];
    if (!action) return;
    const previousAction = currentActionRef.current === action ? null : currentActionRef.current;
    currentActionRef.current = action;
    if (action.isRunning()) return; // still fading out from a moment ago: it only has to come back
    action.reset().setEffectiveWeight(previousAction ? 0 : 1).play();
    // Another build keeps breathing and looking from the same moment, instead of turning the head back to the start.
    if (previousAction && isIdleAction(previousAction) && isIdleAction(action)) action.syncWith(previousAction);
  }, [actions, clipName]);

  // Every weight follows a leading weight that follows the wanted one: a soft start and a soft end. They always add up to 1,
  // even when the player changes the animation in the middle of a transition.
  useFrame((_, secondsPassed) => {
    const change = 1 - Math.exp(-TRANSITION_SPEED * secondsPassed);
    const leadingWeights = leadingWeightsRef.current;
    for (const action of Object.values(actions)) {
      if (!action?.isRunning()) continue;
      const wantedWeight = action === currentActionRef.current ? 1 : 0;
      const weight = action.getEffectiveWeight();
      const previousLeadingWeight = leadingWeights.get(action) ?? weight;
      const leadingWeight = previousLeadingWeight + (wantedWeight - previousLeadingWeight) * change;
      if (wantedWeight === 0 && weight < SMALLEST_WEIGHT && leadingWeight < SMALLEST_WEIGHT) {
        action.stop();
        leadingWeights.delete(action);
        continue;
      }
      leadingWeights.set(action, leadingWeight);
      action.setEffectiveWeight(weight + (leadingWeight - weight) * change);
    }
  });

  // What the celebration changes in the face.
  useEffect(() => {
    const changes: ((amount: number) => void)[] = [];
    clonedScene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const morphIndex = object.morphTargetDictionary?.[CELEBRATION_MORPH];
      const morphInfluences = object.morphTargetInfluences;
      if (morphIndex !== undefined && morphInfluences) {
        changes.push((amount) => {
          morphInfluences[morphIndex] = amount;
        });
      }
      const shadowRelief = object.material.userData.shadowRelief as { value: number } | undefined;
      if (shadowRelief) {
        changes.push((amount) => {
          shadowRelief.value = STRONGEST_SHADOW_RELIEF * amount;
        });
      }
    });
    celebrationFaceRef.current = changes;
  }, [clonedScene, quality]);

  useFrame(() => {
    const amount = getCelebrationAmount(actions[CELEBRATION_CLIP]);
    celebrationFaceRef.current.forEach((change) => change(amount));
  });

  return <primitive object={clonedScene} />;
}

useGLTF.preload(AVATAR_3D_MODEL_URL, USES_DRACO);
