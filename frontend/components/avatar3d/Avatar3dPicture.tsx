"use client";

import { useGLTF } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useEffectEvent, useRef } from "react";
import { NeutralToneMapping } from "three";

import { useAvatar3dQualityStore } from "@/stores/avatar3dQualityStore";

import type { Avatar3dConfig, Avatar3dKit } from "./avatar3dConfig";
import { Avatar3dErrorBoundary } from "./Avatar3dErrorBoundary";
import { AVATAR_3D_MODEL_URL, Avatar3dModel } from "./Avatar3dModel";
import { Avatar3dCamera, Avatar3dGroundShadow, Avatar3dSimpleStudio, Avatar3dStudio } from "./Avatar3dStudio";
import { CAMERA_FIELD_OF_VIEW, getBodyFraming } from "./avatar3dZoom";
import { useCrestPicture } from "./useCrestPicture";

// In CSS pixels. The picture has twice as many, whatever the screen of the device.
const PICTURE_WIDTH = 540;
const PICTURE_HEIGHT = 720;
const PIXEL_RATIO = 2;
const FRAMING = getBodyFraming("idle");
// The lights, the shadow and the textures are only ready after the first frames.
const FRAMES_BEFORE_PICTURE = 12;
const TIMEOUT_MILLISECONDS = 45_000;
/** A longer time between two frames means that the browser stopped to draw. */
const LONGEST_FRAME_MILLISECONDS = 1_000;

/** Renders the scene itself, because what WebGL drew can only be copied before the frame ends. */
function PictureTaker({ onDrawn }: Readonly<{ onDrawn: (picture: HTMLCanvasElement) => void }>) {
  const frameCountRef = useRef(0);

  useFrame(({ camera, gl, scene }) => {
    gl.render(scene, camera);
    frameCountRef.current += 1;

    if (frameCountRef.current !== FRAMES_BEFORE_PICTURE) {
      return;
    }

    const picture = document.createElement("canvas");
    picture.width = gl.domElement.width;
    picture.height = gl.domElement.height;
    picture.getContext("2d")?.drawImage(gl.domElement, 0, 0);
    onDrawn(picture);
  }, 1);

  return null;
}

function FailureNotice({ onFailure }: Readonly<{ onFailure: () => void }>) {
  const handleFailure = useEffectEvent(onFailure);

  useEffect(() => {
    // Without this, a new try would get the error of the download again.
    useGLTF.clear(AVATAR_3D_MODEL_URL);
    handleFailure();
  }, []);

  return null;
}

/**
 * Draws the avatar once, without a background, and gives the picture to `onDrawn`. Nothing is shown. Unlike
 * `Avatar3dViewer`, it also draws while the screen does not show this part of the page. Remove it after the answer.
 */
export function Avatar3dPicture({
  clubKit,
  config,
  isCaptain,
  onDrawn,
  onFailure,
}: Readonly<{
  clubKit: Avatar3dKit;
  config: Avatar3dConfig;
  isCaptain: boolean;
  onDrawn: (picture: HTMLCanvasElement) => void;
  onFailure: () => void;
}>) {
  const quality = useAvatar3dQualityStore((state) => state.quality);
  const isLowQuality = quality === "low";
  const { isLoading: isCrestLoading } = useCrestPicture(clubKit.crestUrl);
  const handleTimeout = useEffectEvent(onFailure);

  // Counts only while the browser draws: in a tab in the background it stops, and the picture has to wait too.
  useEffect(() => {
    let drawingMilliseconds = 0;
    let lastTime = performance.now();
    let request = window.requestAnimationFrame(function countTime(time) {
      drawingMilliseconds += Math.min(time - lastTime, LONGEST_FRAME_MILLISECONDS);
      lastTime = time;

      if (drawingMilliseconds > TIMEOUT_MILLISECONDS) {
        handleTimeout();
        return;
      }

      request = window.requestAnimationFrame(countTime);
    });

    return () => window.cancelAnimationFrame(request);
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 -z-10 opacity-0"
      style={{ height: PICTURE_HEIGHT, width: PICTURE_WIDTH }}
    >
      <Avatar3dErrorBoundary fallback={<FailureNotice onFailure={onFailure} />}>
        <Canvas
          camera={{ far: 30, fov: CAMERA_FIELD_OF_VIEW, near: 0.5, position: [0, FRAMING.cameraHeight, 6] }}
          dpr={PIXEL_RATIO}
          gl={{ alpha: true, antialias: true, toneMapping: NeutralToneMapping, toneMappingExposure: 1.12 }}
          key={quality}
          shadows={isLowQuality ? false : "percentage"}
        >
          <Avatar3dCamera {...FRAMING} />
          {isLowQuality ? <Avatar3dSimpleStudio /> : <Avatar3dStudio castsShadows />}
          <Avatar3dGroundShadow />
          <Suspense fallback={null}>
            <Avatar3dModel animation="idle" clubKit={clubKit} config={config} isCaptain={isCaptain} quality={quality} />
            {isCrestLoading ? null : <PictureTaker onDrawn={onDrawn} />}
          </Suspense>
        </Canvas>
      </Avatar3dErrorBoundary>
    </div>
  );
}
