import type { Avatar3dAnimation, Avatar3dConfig } from "./avatar3dConfig";

export type Avatar3dFraming = {
  targetHeight: number;
  cameraHeight: number;
  // Size in meters that must fit in the box.
  visibleHeight: number;
  visibleWidth: number;
};

const BODY_FRAMINGS: Record<Avatar3dAnimation, Avatar3dFraming> = {
  idle: { targetHeight: 1.01, cameraHeight: 1.12, visibleHeight: 2.2, visibleWidth: 1.02 },
  // The steps and the arms come towards the camera.
  run: { targetHeight: 1.18, cameraHeight: 1.2, visibleHeight: 2.62, visibleWidth: 1.35 },
  // The arms open wide on the way to the face.
  celebrate: { targetHeight: 1.01, cameraHeight: 1.12, visibleHeight: 2.2, visibleWidth: 1.2 },
};

export function getBodyFraming(animation: Avatar3dAnimation): Avatar3dFraming {
  return BODY_FRAMINGS[animation];
}

export type Avatar3dZoom = {
  // 1 shows the whole player. The shown level can be smaller: see getZoomView.
  level: number;
  // Height in meters the view closes in on. Up and down drags change it.
  focusHeight: number;
  // Radians the camera went around the player (0 is the front) and up. Only the full view tilts.
  azimuth: number;
  tilt: number;
};

// What the preview shows: the limits of the zoom depend on it.
export type Avatar3dZoomScene = { animation: Avatar3dAnimation; aspect: number; config: Pick<Avatar3dConfig, "build" | "earsId"> };
export type Avatar3dZoomView = { level: number; focusHeight: number; visibleSize: number; maxLevel: number; soloBootShare: number };

export const CAMERA_FIELD_OF_VIEW = 20;
export const MIN_ZOOM_LEVEL = 1;
const MAX_ZOOM_LEVEL = 4;
const FACE_HEIGHT = 1.68;
const MIN_TILT = -0.25;
const MAX_TILT = 0.34;

// Half of the room in meters the boots use around the middle of the player during each whole animation.
const BOOTS_ROOM: Record<Avatar3dAnimation, { side: number; front: number; back: number }> = {
  idle: { side: 0.36, front: 0.24, back: 0.1 },
  run: { side: 0.29, front: 0.62, back: 0.78 },
  celebrate: { side: 0.36, front: 0.24, back: 0.1 },
};
const ANIMATIONS_WITH_STILL_BOOTS: Avatar3dAnimation[] = ["idle", "celebrate"];
const BOOTS_MARGIN = 0.05;
// Width in meters of the head with both ears while it looks around, with some air.
const HEAD_ROOM_WIDTH = 0.46;
// The ears that stick out ("De abano").
const FLARED_EARS_ROOM_WIDTH = 0.51;
// The hands in front of the eyes while the player celebrates, closer to the camera than the face.
const RAISED_HANDS_ROOM_WIDTH = 0.58;
const HEAD_ROOM_SCALES: Record<Avatar3dConfig["build"], number> = { lean: 0.97, medium: 1, fat: 1.04 };
// Below the first height the view is about the boots, above the second it is not.
const BOOTS_FOCUS_END = 0.55;
const BODY_FOCUS_START = 1.15;
// Something one meter closer to the camera needs this much more visible size.
const SIZE_PER_DEPTH = 2 * Math.tan((CAMERA_FIELD_OF_VIEW * Math.PI) / 360);

export const DEFAULT_AVATAR_3D_ZOOM: Avatar3dZoom = { level: MIN_ZOOM_LEVEL, focusHeight: FACE_HEIGHT, azimuth: 0, tilt: 0 };

function limit(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(value: number, start: number, end: number) {
  const share = limit((value - start) / (end - start), 0, 1);
  return share * share * (3 - 2 * share);
}

function getFullSize(framing: Avatar3dFraming, aspect: number) {
  return Math.max(framing.visibleHeight, framing.visibleWidth / aspect);
}

/** The visible height that keeps both boots inside the picture during the whole animation, from the side the camera is. */
function getBootsSize({ animation, aspect }: Avatar3dZoomScene, azimuth: number) {
  const { side, front, back } = BOOTS_ROOM[animation];
  const frontShare = Math.abs(Math.cos(azimuth));
  const sideShare = Math.abs(Math.sin(azimuth));
  const halfWidth = side * frontShare + Math.max(front, back) * sideShare + BOOTS_MARGIN;
  const depth = (Math.cos(azimuth) > 0 ? front : back) * frontShare + side * sideShare;
  return (halfWidth * 2) / aspect + depth * SIZE_PER_DEPTH;
}

/** The visible height that keeps the whole face, and the hands in front of it, inside the picture while the player looks around. */
function getHeadSize({ animation, aspect, config }: Avatar3dZoomScene) {
  const earsWidth = config.earsId === "ear_03" ? FLARED_EARS_ROOM_WIDTH : HEAD_ROOM_WIDTH;
  return ((animation === "celebrate" ? RAISED_HANDS_ROOM_WIDTH : earsWidth) * HEAD_ROOM_SCALES[config.build]) / aspect;
}

/** The zoomed view never leaves the area of the full view: near level 1 it stays on the middle of the body. */
function limitFocusHeight(focusHeight: number, framing: Avatar3dFraming, level: number) {
  const reach = (framing.visibleHeight / 2) * (1 - 1 / level);
  return limit(focusHeight, framing.targetHeight - reach, framing.targetHeight + reach);
}

export function createZoomView(): Avatar3dZoomView {
  return { level: MIN_ZOOM_LEVEL, focusHeight: 0, visibleSize: 0, maxLevel: MIN_ZOOM_LEVEL, soloBootShare: 0 };
}

/**
 * What the camera must show. The whole face always fits, also in a narrow preview. Moving boots limit the zoom, so they never leave the picture. The boots of a player who
 * stands still do not: closer than both fit, the view slides to one of them.
 * The result is written to view: whoever asks at every frame gives the same object again.
 */
export function getZoomView(
  zoom: Avatar3dZoom,
  scene: Avatar3dZoomScene,
  framing = getBodyFraming(scene.animation),
  view = createZoomView(),
): Avatar3dZoomView {
  const fullSize = getFullSize(framing, scene.aspect);
  const bootsShare = 1 - smoothstep(limitFocusHeight(zoom.focusHeight, framing, zoom.level), BOOTS_FOCUS_END, BODY_FOCUS_START);
  const bootsLevel = limit(fullSize / getBootsSize(scene, zoom.azimuth), MIN_ZOOM_LEVEL, MAX_ZOOM_LEVEL);
  const headLevel = limit(fullSize / getHeadSize(scene), MIN_ZOOM_LEVEL, MAX_ZOOM_LEVEL);
  const isStandingStill = ANIMATIONS_WITH_STILL_BOOTS.includes(scene.animation);
  const maxLevel = headLevel + ((isStandingStill ? MAX_ZOOM_LEVEL : bootsLevel) - headLevel) * bootsShare;
  const level = Math.min(zoom.level, maxLevel);
  view.level = level;
  view.maxLevel = maxLevel;
  view.focusHeight = limitFocusHeight(zoom.focusHeight, framing, level);
  view.visibleSize = fullSize / level;
  view.soloBootShare = isStandingStill ? bootsShare * smoothstep(level, bootsLevel, bootsLevel * 1.4) : 0;
  return view;
}

/** Back to the whole player, seen from the front, by the shortest way. */
export function resetZoom(zoom: Avatar3dZoom): Avatar3dZoom {
  const fullTurn = 2 * Math.PI;
  return { ...DEFAULT_AVATAR_3D_ZOOM, azimuth: Math.round(zoom.azimuth / fullTurn) * fullTurn };
}

export function changeZoomLevel(zoom: Avatar3dZoom, factor: number, scene: Avatar3dZoomScene): Avatar3dZoom {
  const view = getZoomView(zoom, scene);
  const level = limit(view.level * factor, MIN_ZOOM_LEVEL, view.maxLevel);
  // At the limit of the boots: keep the level the player asked for, it comes back higher up.
  if (factor > 1 && level <= zoom.level) return zoom;
  // Back at the full view the next zoom goes to the face again.
  return level === MIN_ZOOM_LEVEL ? { ...zoom, level, focusHeight: FACE_HEIGHT } : { ...zoom, level };
}

/** share: part of the visible height to move, positive is up. */
export function moveZoomFocus(zoom: Avatar3dZoom, share: number, scene: Avatar3dZoomScene): Avatar3dZoom {
  const framing = getBodyFraming(scene.animation);
  const view = getZoomView(zoom, scene, framing);
  return { ...zoom, focusHeight: limitFocusHeight(view.focusHeight + (share * framing.visibleHeight) / view.level, framing, zoom.level) };
}

/** Turns the camera around the player and, in the full view, tilts it. In radians. */
export function turnZoom(zoom: Avatar3dZoom, azimuthChange: number, tiltChange: number): Avatar3dZoom {
  return { ...zoom, azimuth: zoom.azimuth + azimuthChange, tilt: limit(zoom.tilt + tiltChange, MIN_TILT, MAX_TILT) };
}
