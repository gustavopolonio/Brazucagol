"use client";

import { PerformanceMonitor, useGLTF } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import * as THREE from "three";

import type { Avatar3dConfig, Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dErrorBoundary } from "@/components/avatar3d/Avatar3dErrorBoundary";
import { AVATAR_3D_MODEL_URL, USES_DRACO } from "@/components/avatar3d/Avatar3dModel";
import { Avatar3dFrameLimiter } from "@/components/avatar3d/Avatar3dStudio";
import { useAvatar3dQualityStore, type Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import type { GoalkeeperKit } from "../goalkeeperKit";
import { getAllKickMoments, selectPenaltyClips } from "../penaltyClips";
import { getPenaltyPixelRatio } from "../penaltyFraming";
import type { KickMoments, PenaltySequence } from "../penaltySequence";

import { Ball } from "./Ball";
import type { HeldBall } from "./characterPose";
import { Goal } from "./Goal";
import { Goalkeeper } from "./Goalkeeper";
import { KickerAvatar } from "./KickerAvatar";
import { PenaltyCamera } from "./PenaltyCamera";
import { ModelRelease, PENALTY_ANIMATIONS_URL, PENALTY_MODEL_URL, usePenaltyAnimations } from "./penaltyModel";
import { Pitch } from "./Pitch";
import { StadiumBackdrop } from "./StadiumBackdrop";

const LOW_QUALITY_FRAMES_PER_SECOND = 30;
// Below the first number of frames per second the scene draws fewer pixels.
const FRAME_RATE_BOUNDS: [number, number] = [26, 55];
// Everything the scene downloads.
const MODEL_URLS = [PENALTY_MODEL_URL, PENALTY_ANIMATIONS_URL, AVATAR_3D_MODEL_URL];
// The first picture compiles the materials, so the player can only choose after it.
const FRAMES_UNTIL_READY = 2;

function subscribeToViewport(onChange: () => void) {
  window.addEventListener("resize", onChange);
  window.addEventListener("orientationchange", onChange);
  return () => {
    window.removeEventListener("resize", onChange);
    window.removeEventListener("orientationchange", onChange);
  };
}

/** Follows the size of the screen: turning the phone or resizing the window changes how many pixels are affordable. */
function usePixelRatio(isLowQuality: boolean, isTooSlow: boolean): number {
  return useSyncExternalStore(subscribeToViewport, () => {
    const pixelRatio = getPenaltyPixelRatio(window.innerWidth, window.innerHeight, window.devicePixelRatio, isLowQuality || isTooSlow);
    return isTooSlow ? Math.min(1, pixelRatio) : pixelRatio;
  });
}

function ReadySignal({ onReady }: Readonly<{ onReady: () => void }>) {
  const drawnFramesRef = useRef(0);

  useFrame(() => {
    drawnFramesRef.current += 1;
    if (drawnFramesRef.current === FRAMES_UNTIL_READY) onReady();
  });

  return null;
}

function ModelCheck({ url }: Readonly<{ url: string }>) {
  useGLTF(url, USES_DRACO);
  return null;
}

function ForgetModel({ url }: Readonly<{ url: string }>) {
  useEffect(() => useGLTF.clear(url), [url]);
  return null;
}

/**
 * Drawn when a model could not be downloaded. A failure is remembered until it is forgotten, so without this opening the
 * scene again would fail again. Only what failed is forgotten: the rest does not have to be downloaded again, and the other
 * avatars of the page use the avatar.
 */
function LoadFailure({ onLoadFailed }: Readonly<{ onLoadFailed: () => void }>) {
  useEffect(() => onLoadFailed(), [onLoadFailed]);

  return MODEL_URLS.map((url) => (
    <Avatar3dErrorBoundary fallback={<ForgetModel url={url} />} key={url}>
      <Suspense fallback={null}>
        <ModelCheck url={url} />
      </Suspense>
    </Avatar3dErrorBoundary>
  ));
}

type PlayersProps = {
  sequenceRef: RefObject<PenaltySequence>;
  kickerConfig: Avatar3dConfig;
  kickerKit: Avatar3dKit;
  goalkeeperKit: GoalkeeperKit;
  quality: Avatar3dQuality;
  onReady: (kickMoments: Record<string, KickMoments>) => void;
};

/** Everything the clips move, and the ball they touch. */
function Players({ sequenceRef, kickerConfig, kickerKit, goalkeeperKit, quality, onReady }: Readonly<PlayersProps>) {
  const penaltyAnimations = usePenaltyAnimations();
  const { animations: avatarAnimations } = useGLTF(AVATAR_3D_MODEL_URL, USES_DRACO);
  const { build, dominantFoot } = kickerConfig;
  const clips = useMemo(
    () => selectPenaltyClips([...avatarAnimations, ...penaltyAnimations], { build, dominantFoot }),
    [avatarAnimations, build, dominantFoot, penaltyAnimations],
  );
  const kickMoments = useMemo(() => getAllKickMoments(clips), [clips]);
  const heldBallRef = useRef<HeldBall>({ position: new THREE.Vector3(), rotation: new THREE.Quaternion() });

  return (
    <>
      <Goalkeeper clips={clips} heldBallRef={heldBallRef} kit={goalkeeperKit} sequenceRef={sequenceRef} />
      <Ball heldBallRef={heldBallRef} quality={quality} sequenceRef={sequenceRef} />
      <KickerAvatar clips={clips} clubKit={kickerKit} config={kickerConfig} quality={quality} sequenceRef={sequenceRef} />
      <ReadySignal onReady={() => onReady(kickMoments)} />
    </>
  );
}

type PenaltyCanvasProps = {
  sequenceRef: RefObject<PenaltySequence>;
  kickerConfig: Avatar3dConfig;
  kickerKit: Avatar3dKit;
  goalkeeperKit: GoalkeeperKit;
  onReady: (kickMoments: Record<string, KickMoments>) => void;
  onLoadFailed: () => void;
};

export function PenaltyCanvas({ sequenceRef, kickerConfig, kickerKit, goalkeeperKit, onReady, onLoadFailed }: Readonly<PenaltyCanvasProps>) {
  // Read once: changing the quality rebuilds a canvas, and that must not happen in the middle of the kick.
  const [quality] = useState(() => useAvatar3dQualityStore.getState().quality);
  const isTooSlowRef = useRef(false);
  const [isTooSlow, setIsTooSlow] = useState(false);
  const isLowQuality = quality === "low";
  const pixelRatio = usePixelRatio(isLowQuality, isTooSlow);

  // A slow scene is the sign of a weak phone: from the next time on, everything uses the low quality.
  useEffect(() => {
    return () => {
      if (isTooSlowRef.current) useAvatar3dQualityStore.getState().lowerQuality();
    };
  }, []);

  function handleSlowScene() {
    isTooSlowRef.current = true;
    setIsTooSlow(true);
  }

  return (
    <Canvas
      camera={{ near: 0.5, far: 60 }}
      dpr={pixelRatio}
      frameloop={isLowQuality ? "demand" : "always"}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.12 }}
    >
      <PenaltyCamera dominantFoot={kickerConfig.dominantFoot} />
      {isLowQuality ? <Avatar3dFrameLimiter framesPerSecond={LOW_QUALITY_FRAMES_PER_SECOND} /> : null}
      {/* The sun comes from behind the kicker, so the camera sees the lit side of both players. */}
      <hemisphereLight args={["#eef4ff", "#6f8f58", 1.9]} />
      <directionalLight color="#fff0dc" intensity={2.5} position={[-4, 7, 7]} />
      <directionalLight color="#ffffff" intensity={1.2} position={[5, 5, -9]} />
      <Avatar3dErrorBoundary fallback={<LoadFailure onLoadFailed={onLoadFailed} />}>
        <Suspense fallback={null}>
          <StadiumBackdrop quality={quality} />
          <Pitch quality={quality} />
          <Goal quality={quality} sequenceRef={sequenceRef} />
          <Players
            goalkeeperKit={goalkeeperKit}
            kickerConfig={kickerConfig}
            kickerKit={kickerKit}
            onReady={onReady}
            quality={quality}
            sequenceRef={sequenceRef}
          />
          <ModelRelease />
          {isLowQuality || isTooSlow ? null : <PerformanceMonitor bounds={() => FRAME_RATE_BOUNDS} onDecline={handleSlowScene} />}
        </Suspense>
      </Avatar3dErrorBoundary>
    </Canvas>
  );
}
