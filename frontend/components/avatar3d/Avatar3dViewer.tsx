"use client";

import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState } from "react";
import { NeutralToneMapping, Vector3 } from "three";

import { useAvatar3dQualityStore } from "@/stores/avatar3dQualityStore";
import { usePenaltySceneStore } from "@/stores/penaltySceneStore";

import { DEFAULT_CLUB_KIT, type Avatar3dAnimation, type Avatar3dConfig, type Avatar3dKit } from "./avatar3dConfig";
import { Avatar3dErrorBoundary } from "./Avatar3dErrorBoundary";
import { Avatar3dModel } from "./Avatar3dModel";
import { Avatar3dCamera, Avatar3dFrameLimiter, Avatar3dGroundShadow, Avatar3dSimpleStudio, Avatar3dStudio } from "./Avatar3dStudio";
import { CAMERA_FIELD_OF_VIEW, getBodyFraming, MIN_ZOOM_LEVEL, type Avatar3dZoom } from "./avatar3dZoom";
import { Avatar3dCloseViewModel, Avatar3dZoomCamera } from "./Avatar3dZoomCamera";

type Avatar3dViewerProps = {
  config: Avatar3dConfig;
  // The club decides both; the defaults are used until the clubs API exists.
  clubKit?: Avatar3dKit;
  isCaptain?: boolean;
  animation?: Avatar3dAnimation;
  className?: string;
  // "face" frames only the head (used for small round avatars).
  variant?: "full" | "face";
  // Empty space above the hair, in meters (for a title over the avatar).
  headroom?: number;
  // Stops drawing, e.g. while the editor covers this avatar.
  isPaused?: boolean;
  // Only the editor lets the player zoom. Whoever gives it also moves the camera: the viewer then ignores drags.
  zoom?: Avatar3dZoom;
};

const FACE_FRAMING = { targetHeight: 1.735, cameraHeight: 1.75, visibleHeight: 0.62, visibleWidth: 0.5 };
// Sharp on high density screens without wasting GPU on 3x phones. The tiny face is always drawn larger than it is shown.
const BODY_PIXEL_RATIO: [number, number] = [1.5, 2];
const FACE_PIXEL_RATIO: [number, number] = [2, 3];
const LOW_QUALITY_PIXEL_RATIO: [number, number] = [1, 1.5];
// Close up the picture must be sharper. The preview of the editor is small, so it stays cheap.
const LOW_QUALITY_ZOOM_PIXEL_RATIO: [number, number] = [1.5, 2];
const LOW_QUALITY_FRAMES_PER_SECOND = 30;
// A weak phone that draws the sharper picture slower than this goes back to fewer pixels.
const LOW_QUALITY_FRAME_RATE_BOUNDS: [number, number] = [22, 60];
// Below the first number of frames per second the avatar changes to low quality.
const FRAME_RATE_BOUNDS: [number, number] = [26, 55];

/** False while the element is scrolled out of view, so it costs nothing. */
function useIsOnScreen() {
  const elementRef = useRef<HTMLDivElement>(null);
  const [isOnScreen, setIsOnScreen] = useState(true);

  useEffect(() => {
    if (!elementRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setIsOnScreen(entry.isIntersecting));
    observer.observe(elementRef.current);
    return () => observer.disconnect();
  }, []);

  return { elementRef, isOnScreen };
}

export function Avatar3dViewer({
  config,
  clubKit = DEFAULT_CLUB_KIT,
  isCaptain = false,
  animation = "idle",
  className,
  variant = "full",
  headroom = 0,
  isPaused = false,
  zoom,
}: Avatar3dViewerProps) {
  const quality = useAvatar3dQualityStore((state) => state.quality);
  const lowerQuality = useAvatar3dQualityStore((state) => state.lowerQuality);
  // The scene of the kicks covers the whole screen: the GPU is all for it.
  const isCovered = usePenaltySceneStore((state) => state.openActionId !== null);
  const [isTooSlowForSharpZoom, setIsTooSlowForSharpZoom] = useState(false);
  const [headOffsetRef] = useState(() => ({ current: new Vector3() }));
  const { elementRef, isOnScreen } = useIsOnScreen();
  const isLowQuality = quality === "low";
  const isFace = variant === "face";
  const bodyFraming = getBodyFraming(animation);
  const framing = isFace
    ? FACE_FRAMING
    : { ...bodyFraming, targetHeight: bodyFraming.targetHeight + headroom / 2, visibleHeight: bodyFraming.visibleHeight + headroom };

  // On weak phones the body is drawn 30 times per second and the tiny face is a still picture.
  const activeFrameLoop = isLowQuality ? "demand" : "always";
  const highPixelRatio = isFace ? FACE_PIXEL_RATIO : BODY_PIXEL_RATIO;
  const isSharpZoom = isLowQuality && zoom !== undefined && zoom.level > MIN_ZOOM_LEVEL && !isTooSlowForSharpZoom;
  const lowPixelRatio = isSharpZoom ? LOW_QUALITY_ZOOM_PIXEL_RATIO : LOW_QUALITY_PIXEL_RATIO;

  return (
    <div className={className ?? "h-[420px] w-full"} ref={elementRef}>
      <Avatar3dErrorBoundary fallback={<div aria-hidden className="h-full w-full bg-black/5" />}>
        <Canvas
          camera={{ position: [0, framing.cameraHeight, 6], fov: isFace ? 14 : CAMERA_FIELD_OF_VIEW, near: 0.5, far: 30 }}
          dpr={isLowQuality ? lowPixelRatio : highPixelRatio}
          frameloop={isPaused || isCovered || !isOnScreen ? "never" : activeFrameLoop}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: NeutralToneMapping, toneMappingExposure: 1.12 }}
          key={quality}
          shadows={isFace || isLowQuality ? false : "percentage"}
        >
          {zoom ? <Avatar3dZoomCamera animation={animation} config={config} framing={framing} headOffsetRef={headOffsetRef} zoom={zoom} /> : <Avatar3dCamera {...framing} />}
          {isLowQuality ? <Avatar3dSimpleStudio /> : <Avatar3dStudio castsShadows={!isFace} />}
          {isLowQuality && !isFace ? <Avatar3dFrameLimiter framesPerSecond={LOW_QUALITY_FRAMES_PER_SECOND} /> : null}
          {isFace || isLowQuality ? null : <PerformanceMonitor bounds={() => FRAME_RATE_BOUNDS} onDecline={lowerQuality} />}
          {isSharpZoom ? <PerformanceMonitor bounds={() => LOW_QUALITY_FRAME_RATE_BOUNDS} iterations={6} onDecline={() => setIsTooSlowForSharpZoom(true)} /> : null}
          <Suspense fallback={null}>
            <Avatar3dModel animation={isFace ? "idle" : animation} clubKit={clubKit} config={config} isCaptain={isCaptain} quality={quality} />
            {zoom ? <Avatar3dCloseViewModel headOffsetRef={headOffsetRef} /> : null}
          </Suspense>
          {isFace ? null : <Avatar3dGroundShadow />}
          {isFace || zoom ? null : <OrbitControls enablePan={false} enableZoom={false} makeDefault maxPolarAngle={1.8} minPolarAngle={1.2} />}
        </Canvas>
      </Avatar3dErrorBoundary>
    </div>
  );
}
