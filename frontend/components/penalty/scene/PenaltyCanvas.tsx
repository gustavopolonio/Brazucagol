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

import { WALL_PLAYER_LOOKS, type GoalkeeperKit, type WallKit } from "../goalkeeperKit";
import { pickFreeKickPlace } from "../freeKickPlace";
import { moveKickStage, PENALTY_STAGE, readFreeKickStage, type KickStage } from "../kickStage";
import { getAllKickMoments, selectPenaltyClips } from "../penaltyClips";
import { getForcedFreeKickSide } from "../penaltyDevelopmentOptions";
import { getKickAngle } from "../penaltyField";
import { getPenaltyPixelRatio } from "../penaltyFraming";
import type { KickActionId } from "../penaltyKickTypes";
import type { KickMoments, PenaltySequence } from "../penaltySequence";

import { Ball } from "./Ball";
import type { HeldBall } from "./characterPose";
import { Goal } from "./Goal";
import { Goalkeeper } from "./Goalkeeper";
import { KickerAvatar } from "./KickerAvatar";
import { PenaltyCamera } from "./PenaltyCamera";
import {
  FREE_KICK_ANIMATIONS_URL,
  FREE_KICK_MODEL_URL,
  ModelRelease,
  PENALTY_ANIMATIONS_URL,
  PENALTY_MODEL_URL,
  usePartCopy,
  usePenaltyAnimations,
} from "./penaltyModel";
import { Pitch } from "./Pitch";
import { StadiumBackdrop } from "./StadiumBackdrop";
import { WallPlayer } from "./WallPlayer";

const LOW_QUALITY_FRAMES_PER_SECOND = 30;
// Below the first number of frames per second the scene draws fewer pixels.
const FRAME_RATE_BOUNDS: [number, number] = [26, 55];
// Everything each scene downloads.
const PENALTY_URLS = [PENALTY_MODEL_URL, PENALTY_ANIMATIONS_URL, AVATAR_3D_MODEL_URL];
const MODEL_URLS: Record<KickActionId, readonly string[]> = {
  penalty: PENALTY_URLS,
  free_kick: [...PENALTY_URLS, FREE_KICK_MODEL_URL, FREE_KICK_ANIMATIONS_URL],
};
// Meters. From the farthest place of a free kick on one side, the end of the stand on the other side is about 75 m away.
const FARTHEST_VISIBLE_DISTANCES: Record<KickActionId, number> = { penalty: 60, free_kick: 80 };
const NO_ANIMATIONS: THREE.AnimationClip[] = [];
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
function LoadFailure({ actionId, onLoadFailed }: Readonly<{ actionId: KickActionId; onLoadFailed: () => void }>) {
  useEffect(() => onLoadFailed(), [onLoadFailed]);

  return MODEL_URLS[actionId].map((url) => (
    <Avatar3dErrorBoundary fallback={<ForgetModel url={url} />} key={url}>
      <Suspense fallback={null}>
        <ModelCheck url={url} />
      </Suspense>
    </Avatar3dErrorBoundary>
  ));
}

type SceneProps = {
  actionId: KickActionId;
  sequenceRef: RefObject<PenaltySequence>;
  kickerConfig: Avatar3dConfig;
  kickerKit: Avatar3dKit;
  goalkeeperKit: GoalkeeperKit;
  wallKit: WallKit;
  quality: Avatar3dQuality;
  onReady: (kickMoments: Record<string, KickMoments>) => void;
};

type StageProps = SceneProps & {
  stage: KickStage;
  // The clips that the penalty does not have.
  extraAnimations: readonly THREE.AnimationClip[];
};

/** Everything the clips move, and the ball they touch. */
function Players({ actionId, stage, extraAnimations, sequenceRef, kickerConfig, kickerKit, goalkeeperKit, wallKit, quality, onReady }: Readonly<StageProps>) {
  const penaltyAnimations = usePenaltyAnimations(PENALTY_ANIMATIONS_URL);
  const { animations: avatarAnimations } = useGLTF(AVATAR_3D_MODEL_URL, USES_DRACO);
  const { build, dominantFoot } = kickerConfig;
  const clips = useMemo(
    () => selectPenaltyClips([...avatarAnimations, ...penaltyAnimations, ...extraAnimations], { build, dominantFoot }, actionId),
    [actionId, avatarAnimations, build, dominantFoot, extraAnimations, penaltyAnimations],
  );
  const kickMoments = useMemo(() => getAllKickMoments(clips, actionId), [actionId, clips]);
  const heldBallRef = useRef<HeldBall>({ position: new THREE.Vector3(), rotation: new THREE.Quaternion() });

  return (
    <>
      <Goalkeeper ballSpot={stage.ballSpot} clips={clips} heldBallRef={heldBallRef} kit={goalkeeperKit} sequenceRef={sequenceRef} />
      {stage.wall.map((player, playerIndex) => (
        <WallPlayer
          clips={clips}
          key={playerIndex}
          kit={wallKit}
          look={WALL_PLAYER_LOOKS[playerIndex % WALL_PLAYER_LOOKS.length]}
          player={player}
          sequenceRef={sequenceRef}
          turnAngle={getKickAngle(stage.ballSpot)}
        />
      ))}
      <Ball heldBallRef={heldBallRef} quality={quality} sequenceRef={sequenceRef} stage={stage} />
      <KickerAvatar
        ballSpot={stage.ballSpot}
        clips={clips}
        clubKit={kickerKit}
        config={kickerConfig}
        quality={quality}
        sequenceRef={sequenceRef}
      />
      <ReadySignal onReady={() => onReady(kickMoments)} />
    </>
  );
}

/** The stadium, the camera and the players: the same for every kick, in other places. */
function Stage(props: Readonly<StageProps>) {
  const { stage, sequenceRef, kickerConfig, quality } = props;

  return (
    <>
      <PenaltyCamera dominantFoot={kickerConfig.dominantFoot} presets={stage.framingPresets} />
      <StadiumBackdrop quality={quality} />
      <Pitch quality={quality} />
      <Goal quality={quality} sequenceRef={sequenceRef} stage={stage} />
      <Players {...props} />
      <ModelRelease url={PENALTY_MODEL_URL} />
    </>
  );
}

/** The free kick adds a wall and more grass, because its camera stands behind the end of the pitch of the penalty. */
function FreeKickStage(props: Readonly<SceneProps>) {
  const { scene } = useGLTF(FREE_KICK_MODEL_URL, USES_DRACO);
  const freeKickAnimations = usePenaltyAnimations(FREE_KICK_ANIMATIONS_URL);
  // Once: every kick opens the scene again, and nothing may move while it is open.
  const [place] = useState(() => pickFreeKickPlace(Math.random, getForcedFreeKickSide()));
  const { dominantFoot } = props.kickerConfig;
  const stage = useMemo(() => moveKickStage(readFreeKickStage(scene), place, dominantFoot), [dominantFoot, place, scene]);
  const nearPitch = usePartCopy(scene, "freekick_pitch_near", props.quality);

  return (
    <>
      <primitive object={nearPitch} />
      <Stage {...props} extraAnimations={freeKickAnimations} stage={stage} />
      <ModelRelease url={FREE_KICK_MODEL_URL} />
    </>
  );
}

type PenaltyCanvasProps = Omit<SceneProps, "quality"> & { onLoadFailed: () => void };

export function PenaltyCanvas({ onLoadFailed, ...sceneProps }: Readonly<PenaltyCanvasProps>) {
  const { actionId } = sceneProps;
  // Read once: changing the quality rebuilds a canvas, and that must not happen in the middle of the kick.
  const [quality] = useState(() => useAvatar3dQualityStore.getState().quality);
  const isTooSlowRef = useRef(false);
  const [isTooSlow, setIsTooSlow] = useState(false);
  const isLowQuality = quality === "low";
  const pixelRatio = usePixelRatio(isLowQuality, isTooSlow);

  // All the files at the same time. Without this, each one would wait for the ones that the component before it needs.
  useEffect(() => {
    for (const url of MODEL_URLS[actionId]) useGLTF.preload(url, USES_DRACO);
  }, [actionId]);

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
      camera={{ near: 0.5, far: FARTHEST_VISIBLE_DISTANCES[actionId] }}
      dpr={pixelRatio}
      frameloop={isLowQuality ? "demand" : "always"}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.12 }}
    >
      {isLowQuality ? <Avatar3dFrameLimiter framesPerSecond={LOW_QUALITY_FRAMES_PER_SECOND} /> : null}
      {/* The sun comes from behind the kicker, so the camera sees the lit side of both players. */}
      <hemisphereLight args={["#eef4ff", "#6f8f58", 1.9]} />
      <directionalLight color="#fff0dc" intensity={2.5} position={[-4, 7, 7]} />
      <directionalLight color="#ffffff" intensity={1.2} position={[5, 5, -9]} />
      <Avatar3dErrorBoundary fallback={<LoadFailure actionId={actionId} onLoadFailed={onLoadFailed} />}>
        <Suspense fallback={null}>
          {actionId === "free_kick" ? (
            <FreeKickStage {...sceneProps} quality={quality} />
          ) : (
            <Stage {...sceneProps} extraAnimations={NO_ANIMATIONS} quality={quality} stage={PENALTY_STAGE} />
          )}
          {isLowQuality || isTooSlow ? null : <PerformanceMonitor bounds={() => FRAME_RATE_BOUNDS} onDecline={handleSlowScene} />}
        </Suspense>
      </Avatar3dErrorBoundary>
    </Canvas>
  );
}
