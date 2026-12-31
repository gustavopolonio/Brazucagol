"use client";

import { useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import * as THREE from "three";

import { SHADOW_HEIGHT } from "@/components/penalty/penaltyField";
import { keepAlwaysDrawn } from "@/components/penalty/scene/characterPose";
import { disposeSkeletons, ModelRelease, separateGeometries, usePartCopy } from "@/components/penalty/scene/penaltyModel";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { DEFAULT_CLUB_KIT, type Avatar3dConfig } from "./avatar3dConfig";
import { Avatar3dHiddenStage } from "./Avatar3dHiddenStage";
import { AVATAR_3D_MODEL_URL, Avatar3dModel, USES_DRACO } from "./Avatar3dModel";
import { Avatar3dCamera, Avatar3dGroundShadow, Avatar3dSimpleStudio, Avatar3dStudio } from "./Avatar3dStudio";
import { CAMERA_FIELD_OF_VIEW, getBodyFraming } from "./avatar3dZoom";

// The clips and the ball (avatar-source/README-juggle.md). Not preloaded: only who records a video downloads it.
const JUGGLE_MODEL_URL = "/avatar/juggle-animations.glb";
const MODEL_URLS = [AVATAR_3D_MODEL_URL, JUGGLE_MODEL_URL];
const JUGGLE_CLIPS: Record<Avatar3dConfig["build"], string> = { fat: "juggle_fat", lean: "juggle_lean", medium: "juggle" };
const BALL_NAME = "juggle_ball";
const BALL_SHADOW_SCALE = 0.42;

// In CSS pixels. The pictures have as many pixels as the film asks for, whatever the screen of the device.
const STAGE_HEIGHT = 270;
const STAGE_WIDTH = 360;
const FRAMING = getBodyFraming("idle");
const CAMERA_DISTANCE = 6;
// To the right of the player: from there the ball does not cover his face.
const CAMERA_AZIMUTH = THREE.MathUtils.degToRad(-30);
const CAMERA_POSITION: [number, number, number] = [
  Math.sin(CAMERA_AZIMUTH) * CAMERA_DISTANCE,
  FRAMING.cameraHeight,
  Math.cos(CAMERA_AZIMUTH) * CAMERA_DISTANCE,
];

/** Who films the player. */
export type Avatar3dJugglerFilm = {
  /** Gets each picture. What WebGL drew can only be copied before this returns. */
  addPicture: (picture: HTMLCanvasElement) => void;
  /** The moment of the clip to draw now, or `null` when no picture is needed. */
  getClipSeconds: (now: number) => number | null;
};

type JugglingPlayerProps = {
  config: Avatar3dConfig;
  /** `null` while it is not ready: nothing is drawn. */
  film: Avatar3dJugglerFilm | null;
  isCaptain: boolean;
  quality: Avatar3dQuality;
};

function JugglingPlayer({ config, film, isCaptain, quality }: Readonly<JugglingPlayerProps>) {
  const { animations, scene: juggleScene } = useGLTF(JUGGLE_MODEL_URL, USES_DRACO);
  const ball = usePartCopy(juggleScene, BALL_NAME, quality);
  const avatarRef = useRef<THREE.Group>(null);
  const ballShadowRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const rootRef = useRef<THREE.Group>(null);
  const clip = animations.find(({ name }) => name === JUGGLE_CLIPS[config.build]);

  if (!clip) {
    throw new Error(`The juggling file has no "${JUGGLE_CLIPS[config.build]}"`);
  }

  // Before the first picture. When this is undone the avatar may already be out of the group, so it is kept here.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const avatar = avatarRef.current?.children[0];
    if (!root || !avatar) return;
    const undoSeparation = separateGeometries(avatar);
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    mixerRef.current = mixer;
    keepAlwaysDrawn(root);
    return () => {
      mixerRef.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      undoSeparation();
      disposeSkeletons(avatar);
    };
  }, [clip]);

  // After everything else of the frame. With a priority, the canvas draws nothing by itself.
  useFrame(({ camera, gl, scene }) => {
    const clipSeconds = film && mixerRef.current ? film.getClipSeconds(performance.now()) : null;
    if (!film || clipSeconds === null) return;
    mixerRef.current?.setTime(clipSeconds);
    ballShadowRef.current?.position.set(ball.position.x, SHADOW_HEIGHT, ball.position.z);
    gl.render(scene, camera);
    film.addPicture(gl.domElement);
  }, 1);

  return (
    <>
      <group ref={rootRef}>
        <group ref={avatarRef}>
          <Avatar3dModel animation={null} clubKit={DEFAULT_CLUB_KIT} config={config} isCaptain={isCaptain} quality={quality} />
        </group>
        <primitive object={ball} />
      </group>
      <group ref={ballShadowRef} scale={BALL_SHADOW_SCALE}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}

/** The browser takes the GPU away when it is out of memory, or when the device needs it: from then on nothing is drawn. */
function ContextLossNotice({ onContextLost }: Readonly<{ onContextLost: () => void }>) {
  const canvas = useThree(({ gl }) => gl.domElement);
  const handleContextLost = useEffectEvent(onContextLost);

  useEffect(() => {
    const listener = () => handleContextLost();
    canvas.addEventListener("webglcontextlost", listener);
    return () => canvas.removeEventListener("webglcontextlost", listener);
  }, [canvas]);

  return null;
}

/**
 * Draws the avatar juggling, without a background, for a film. Nothing is shown. It draws until it is removed, but only the
 * pictures that the film wants.
 */
export function Avatar3dJuggler({
  onContextLost,
  onFailure,
  onTimeout,
  pictureWidth,
  ...player
}: Readonly<JugglingPlayerProps & {
  onContextLost: () => void;
  onFailure: () => void;
  onTimeout: () => void;
  /** In pixels. The proportion is 4:3. */
  pictureWidth: number;
}>) {
  const isLowQuality = player.quality === "low";

  return (
    <Avatar3dHiddenStage
      height={STAGE_HEIGHT}
      modelUrls={MODEL_URLS}
      onFailure={onFailure}
      onTimeout={onTimeout}
      width={STAGE_WIDTH}
    >
      <Canvas
        camera={{ far: 30, fov: CAMERA_FIELD_OF_VIEW, near: 0.5, position: CAMERA_POSITION }}
        dpr={pictureWidth / STAGE_WIDTH}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.NeutralToneMapping,
          toneMappingExposure: 1.12,
        }}
        shadows={isLowQuality ? false : "percentage"}
      >
        <ContextLossNotice onContextLost={onContextLost} />
        <Avatar3dCamera {...FRAMING} />
        {isLowQuality ? <Avatar3dSimpleStudio /> : <Avatar3dStudio castsShadows />}
        <Avatar3dGroundShadow />
        <Suspense fallback={null}>
          <JugglingPlayer {...player} />
          <ModelRelease url={JUGGLE_MODEL_URL} />
        </Suspense>
      </Canvas>
    </Avatar3dHiddenStage>
  );
}
