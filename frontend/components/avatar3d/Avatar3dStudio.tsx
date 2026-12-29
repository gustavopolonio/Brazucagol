"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const SHADOW_TEXTURE_SIZE = 256;
// How much of the camera turn the lights follow, so the player is well lit from any side.
const LIGHT_FOLLOW = 0.8;
// Milliseconds. The refreshes of a screen are never exactly on time.
const FRAME_TIME_TOLERANCE = 4;
// How fast the camera moves to a new framing.
const CAMERA_SPEED = 7;

/** The photo studio of the Blender previews: warm key light, weak fill and two strong rim lights. */
export function Avatar3dStudio({ castsShadows }: Readonly<{ castsShadows: boolean }>) {
  const lightRig = useRef<THREE.Group>(null);

  useFrame(({ camera }) => {
    if (!lightRig.current) return;
    lightRig.current.rotation.y = Math.atan2(camera.position.x, camera.position.z) * LIGHT_FOLLOW;
  });

  return (
    <>
      <Environment frames={1} resolution={256}>
        <color args={["#5c4a48"]} attach="background" />
        <Lightformer color="#fff1de" form="rect" intensity={5} position={[-2.4, 3.4, 4]} scale={[1.7, 1.7, 1]} target={[0, 1.2, 0]} />
        <Lightformer color="#ffe9df" form="rect" intensity={0.8} position={[4, 1.4, 3.4]} scale={[3, 3.6, 1]} target={[0, 1.2, 0]} />
        <Lightformer color="#ffffff" form="rect" intensity={4} position={[3.4, 2, -2.6]} scale={[1.2, 4, 1]} target={[0, 1.2, 0]} />
        <Lightformer color="#fff3f0" form="rect" intensity={3.4} position={[-3.4, 2, -2.6]} scale={[1.2, 4, 1]} target={[0, 1.2, 0]} />
        <Lightformer color="#ffffff" form="rect" intensity={1.6} position={[0, 5, -0.4]} scale={[3, 2, 1]} target={[0, 1.2, 0]} />
      </Environment>
      <group ref={lightRig}>
        <directionalLight
          castShadow={castsShadows}
          color="#fff0dc"
          intensity={2.6}
          position={[-1.7, 3.5, 3.4]}
          shadow-bias={-0.0004}
          shadow-camera-bottom={-1.6}
          shadow-camera-far={9}
          shadow-camera-left={-1.3}
          shadow-camera-near={0.5}
          shadow-camera-right={1.3}
          shadow-camera-top={2.2}
          shadow-mapSize={[2048, 2048]}
          shadow-normalBias={0.012}
          shadow-radius={5}
        />
        <directionalLight color="#ffe6dc" intensity={0.8} position={[2.8, 1.5, 3]} />
        <directionalLight color="#fff8f8" intensity={3.4} position={[2.4, 2.1, -1.9]} />
        <directionalLight color="#fff0ee" intensity={2.8} position={[-2.4, 2.1, -1.9]} />
      </group>
    </>
  );
}

/** The same mood for weak phones: no reflections, no shadows and only two lamps. */
export function Avatar3dSimpleStudio() {
  const lightRig = useRef<THREE.Group>(null);

  useFrame(({ camera }) => {
    if (!lightRig.current) return;
    lightRig.current.rotation.y = Math.atan2(camera.position.x, camera.position.z) * LIGHT_FOLLOW;
  });

  return (
    <>
      <hemisphereLight args={["#fff4ea", "#8a6a62", 1.7]} />
      <group ref={lightRig}>
        <directionalLight color="#fff0dc" intensity={2.3} position={[-1.7, 3.5, 3.4]} />
        <directionalLight color="#fff8f8" intensity={2.6} position={[2.4, 2.1, -1.9]} />
      </group>
    </>
  );
}

/** Draws a few times per second instead of at every screen refresh (the canvas must use frameloop "demand"). */
export function Avatar3dFrameLimiter({ framesPerSecond }: Readonly<{ framesPerSecond: number }>) {
  const invalidate = useThree((state) => state.invalidate);

  // Follows the refreshes of the screen: a timer drifts against them and gives short and long frames.
  useEffect(() => {
    let lastDrawTime = 0;
    let request = window.requestAnimationFrame(function drawWhenDue(time) {
      request = window.requestAnimationFrame(drawWhenDue);
      if (time - lastDrawTime < 1000 / framesPerSecond - FRAME_TIME_TOLERANCE) return;
      lastDrawTime = time;
      invalidate();
    });
    return () => window.cancelAnimationFrame(request);
  }, [framesPerSecond, invalidate]);

  return null;
}

/** Soft dark spot under the feet. */
export function Avatar3dGroundShadow() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = SHADOW_TEXTURE_SIZE;
    canvas.height = SHADOW_TEXTURE_SIZE;
    const context = canvas.getContext("2d");
    if (context) {
      const center = SHADOW_TEXTURE_SIZE / 2;
      const gradient = context.createRadialGradient(center, center, 0, center, center, center);
      gradient.addColorStop(0, "rgba(0, 0, 0, 0.5)");
      gradient.addColorStop(0.45, "rgba(0, 0, 0, 0.26)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, SHADOW_TEXTURE_SIZE, SHADOW_TEXTURE_SIZE);
    }
    return new THREE.CanvasTexture(canvas);
  }, []);

  useEffect(() => {
    return () => texture.dispose();
  }, [texture]);

  return (
    <mesh position={[0, 0.002, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[0.95, 0.6]} />
      <meshBasicMaterial depthWrite={false} map={texture} toneMapped={false} transparent />
    </mesh>
  );
}

type Avatar3dCameraProps = {
  targetHeight: number;
  // Size in meters that must fit in the box.
  visibleHeight: number;
  visibleWidth: number;
  cameraHeight: number;
};

type Framing = { targetHeight: number; cameraHeight: number; visibleSize: number };

/** Moves the camera so the player fills the box, whatever its proportion. It glides when the framing changes. */
export function Avatar3dCamera({ targetHeight, visibleHeight, visibleWidth, cameraHeight }: Readonly<Avatar3dCameraProps>) {
  const shownFramingRef = useRef<(Framing & { aspect: number }) | null>(null);

  useFrame(({ camera, controls, size }, secondsPassed) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const aspect = size.width / size.height;
    const wanted: Framing = { targetHeight, cameraHeight, visibleSize: Math.max(visibleHeight, visibleWidth / aspect) };
    const shown = shownFramingRef.current;
    const change = 1 - Math.exp(-CAMERA_SPEED * secondsPassed);
    const move = (from: number, to: number) => (Math.abs(to - from) < 0.0005 ? to : from + (to - from) * change);
    const framing: Framing = shown?.aspect === aspect
      ? {
        targetHeight: move(shown.targetHeight, wanted.targetHeight),
        cameraHeight: move(shown.cameraHeight, wanted.cameraHeight),
        visibleSize: move(shown.visibleSize, wanted.visibleSize),
      }
      : wanted;
    // Nothing to do: the player may be turning the camera.
    if (
      shown?.aspect === aspect && shown.targetHeight === framing.targetHeight
      && shown.cameraHeight === framing.cameraHeight && shown.visibleSize === framing.visibleSize
    ) return;
    shownFramingRef.current = { ...framing, aspect };

    const distance = framing.visibleSize / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Keep the side the player has turned to.
    const azimuth = Math.atan2(camera.position.x, camera.position.z);
    camera.position.set(Math.sin(azimuth) * distance, framing.cameraHeight, Math.cos(azimuth) * distance);
    camera.lookAt(0, framing.targetHeight, 0);
    camera.updateProjectionMatrix();
    if (controls && "target" in controls && controls.target instanceof THREE.Vector3) controls.target.set(0, framing.targetHeight, 0);
  });

  return null;
}
