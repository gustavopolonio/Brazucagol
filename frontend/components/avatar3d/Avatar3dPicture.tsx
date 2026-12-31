"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useRef } from "react";
import { NeutralToneMapping } from "three";

import { useAvatar3dQualityStore } from "@/stores/avatar3dQualityStore";

import { DEFAULT_CLUB_KIT, type Avatar3dConfig } from "./avatar3dConfig";
import { Avatar3dHiddenStage } from "./Avatar3dHiddenStage";
import { AVATAR_3D_MODEL_URL, Avatar3dModel } from "./Avatar3dModel";
import { Avatar3dCamera, Avatar3dGroundShadow, Avatar3dSimpleStudio, Avatar3dStudio } from "./Avatar3dStudio";
import { CAMERA_FIELD_OF_VIEW, getBodyFraming } from "./avatar3dZoom";

// In CSS pixels. The picture has twice as many, whatever the screen of the device.
const PICTURE_WIDTH = 540;
const PICTURE_HEIGHT = 720;
const PIXEL_RATIO = 2;
const FRAMING = getBodyFraming("idle");
// The lights, the shadow and the textures are only ready after the first frames.
const FRAMES_BEFORE_PICTURE = 12;
const MODEL_URLS = [AVATAR_3D_MODEL_URL];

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

/**
 * Draws the avatar once, without a background, and gives the picture to `onDrawn`. Nothing is shown. Unlike
 * `Avatar3dViewer`, it also draws while the screen does not show this part of the page. Remove it after the answer.
 */
export function Avatar3dPicture({
  config,
  isCaptain,
  onDrawn,
  onFailure,
}: Readonly<{
  config: Avatar3dConfig;
  isCaptain: boolean;
  onDrawn: (picture: HTMLCanvasElement) => void;
  onFailure: () => void;
}>) {
  const quality = useAvatar3dQualityStore((state) => state.quality);
  const isLowQuality = quality === "low";

  return (
    <Avatar3dHiddenStage
      height={PICTURE_HEIGHT}
      modelUrls={MODEL_URLS}
      onFailure={onFailure}
      onTimeout={onFailure}
      width={PICTURE_WIDTH}
    >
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
          <Avatar3dModel animation="idle" clubKit={DEFAULT_CLUB_KIT} config={config} isCaptain={isCaptain} quality={quality} />
          <PictureTaker onDrawn={onDrawn} />
        </Suspense>
      </Canvas>
    </Avatar3dHiddenStage>
  );
}
