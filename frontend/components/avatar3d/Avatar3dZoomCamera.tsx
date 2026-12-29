"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState, type RefObject } from "react";
import * as THREE from "three";

import type { Avatar3dAnimation, Avatar3dConfig } from "./avatar3dConfig";
import { AVATAR_3D_MODEL_URL, USES_DRACO } from "./Avatar3dModel";
import { createZoomView, getZoomView, MIN_ZOOM_LEVEL, type Avatar3dFraming, type Avatar3dZoom } from "./avatar3dZoom";

// How fast the camera moves to a new view.
const CAMERA_SPEED = 7;
const SMALLEST_CHANGE = 0.0005;
// How much the camera looks down (radians) at the boots and at the face. The full view uses the angle of its framing.
const BOOTS_ELEVATION = 0.2;
const FACE_ELEVATION = 0.02;
// Up to the knees the close view stays still; from the chest up it moves along with the head.
const HEAD_FOLLOW_START = 0.6;
const HEAD_FOLLOW_END = 1.3;
// The view is fully close, for the camera angle and the head, at this zoom level.
const CLOSE_LEVEL = 2;
// The middle of the head at rest. The bone starts at the neck: from there a look to the side would not be noticed.
const HEAD_CENTER = new THREE.Vector3(0, 1.68, 0);
// The boot the closest views show.
const SOLO_BOOT = new THREE.Vector3(0.2, 0, 0.07);

const VIEW_KEYS = ["focusHeight", "visibleSize", "elevation", "azimuth", "closeness", "soloBootShare"] as const;
type View = Record<(typeof VIEW_KEYS)[number], number>;

function createView(): View {
  return { focusHeight: 0, visibleSize: 0, elevation: 0, azimuth: 0, closeness: 0, soloBootShare: 0 };
}

/** Everything a frame writes to: it is created once, so drawing creates no objects. */
function createCameraState() {
  return {
    zoomView: createZoomView(),
    wanted: createView(),
    shown: createView(),
    // The shape of the box the shown view was made for. Null before the first frame.
    shownAspect: null as number | null,
    center: new THREE.Vector3(),
  };
}

/**
 * Prepares the model for the close view: measures how far the animation takes the head from its resting place and never
 * hides a moving part. It needs the model: use it after the model, inside the same Suspense.
 */
export function Avatar3dCloseViewModel({ headOffsetRef }: Readonly<{ headOffsetRef: RefObject<THREE.Vector3> }>) {
  const { scene: restingModel } = useGLTF(AVATAR_3D_MODEL_URL, USES_DRACO);
  const centerInHead = useMemo(() => restingModel.getObjectByName("head")?.worldToLocal(HEAD_CENTER.clone()), [restingModel]);
  const currentScene = useThree((state) => state.scene);

  // three.js measures an animated mesh only once. Close up, it would take a hand that came into the picture for outside of it.
  useEffect(() => {
    currentScene.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false;
    });
  }, [currentScene]);

  useFrame(({ scene }) => {
    const head = scene.getObjectByName("head");
    if (!head || !centerInHead) return;
    head.updateWorldMatrix(true, false);
    head.localToWorld(headOffsetRef.current.copy(centerInHead)).sub(HEAD_CENTER);
  });

  return null;
}

type Avatar3dZoomCameraProps = {
  animation: Avatar3dAnimation;
  config: Avatar3dConfig;
  framing: Avatar3dFraming;
  zoom: Avatar3dZoom;
  headOffsetRef: RefObject<THREE.Vector3>;
};

/** Camera of the editor: glides between the whole player and a close view, and keeps a moving head in the picture. */
export function Avatar3dZoomCamera({ animation, config, framing, zoom, headOffsetRef }: Readonly<Avatar3dZoomCameraProps>) {
  const [stateRef] = useState(() => ({ current: createCameraState() }));
  const aspect = useThree(({ size }) => size.width / size.height);
  const zoomScene = { animation, aspect, config };

  useFrame(({ camera }, secondsPassed) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const { zoomView, wanted, shown, shownAspect, center } = stateRef.current;
    const distancePerSize = 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const { level, focusHeight, visibleSize, soloBootShare } = getZoomView(zoom, zoomScene, framing, zoomView);
    const closeness = THREE.MathUtils.smoothstep(level, MIN_ZOOM_LEVEL, CLOSE_LEVEL);
    const fullElevation = Math.atan2(framing.cameraHeight - framing.targetHeight, visibleSize * level * distancePerSize) + zoom.tilt;
    const closeElevation = THREE.MathUtils.lerp(BOOTS_ELEVATION, FACE_ELEVATION, THREE.MathUtils.smoothstep(focusHeight, 0.1, HEAD_FOLLOW_END));
    wanted.focusHeight = focusHeight;
    wanted.visibleSize = visibleSize;
    wanted.elevation = THREE.MathUtils.lerp(fullElevation, closeElevation, closeness);
    wanted.azimuth = zoom.azimuth;
    wanted.closeness = closeness;
    wanted.soloBootShare = soloBootShare;

    // A new shape of the box is shown at once.
    const change = shownAspect === aspect ? 1 - Math.exp(-CAMERA_SPEED * secondsPassed) : 1;
    for (const key of VIEW_KEYS) {
      const difference = wanted[key] - shown[key];
      shown[key] = change === 1 || Math.abs(difference) < SMALLEST_CHANGE ? wanted[key] : shown[key] + difference * change;
    }
    stateRef.current.shownAspect = aspect;

    const headShare = shown.closeness * THREE.MathUtils.smoothstep(shown.focusHeight, HEAD_FOLLOW_START, HEAD_FOLLOW_END);
    center
      .set(0, shown.focusHeight, 0)
      .addScaledVector(headOffsetRef.current, headShare)
      .addScaledVector(SOLO_BOOT, shown.soloBootShare);
    const distance = shown.visibleSize * distancePerSize;
    const levelDistance = Math.cos(shown.elevation) * distance;
    camera.position.set(Math.sin(shown.azimuth) * levelDistance, Math.sin(shown.elevation) * distance, Math.cos(shown.azimuth) * levelDistance).add(center);
    camera.lookAt(center);
  });

  return null;
}
