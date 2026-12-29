import type { Object3D } from "three";

import { BALL_SPOT, type FieldPoint } from "./penaltyField.ts";
import { PENALTY_FRAMING_PRESETS, type FramingPresets, type PenaltyFraming } from "./penaltyFraming.ts";

export type WallPlayer = {
  place: FieldPoint;
  // What he does when the ball is kicked, and how much later than the others.
  clipName: string;
  delaySeconds: number;
  // How he turns to the goal after it.
  lookBackClipName: string;
  // So that the wall does not breathe together.
  waitingOffsetSeconds: number;
};

/** Where a kick happens: what changes from one kind of kick to another in the same stadium. */
export type KickStage = { ballSpot: FieldPoint; framingPresets: FramingPresets; wall: readonly WallPlayer[] };

export const PENALTY_STAGE: KickStage = { ballSpot: BALL_SPOT, framingPresets: PENALTY_FRAMING_PRESETS, wall: [] };

const WALL_PLAYER_NAME = "freekick_wall_";
const WALL_WAITING_OFFSET_SECONDS = 0.7;

function getNode(model: Object3D, name: string): Object3D {
  const node = model.getObjectByName(name);
  if (!node) throw new Error(`The free kick model has no "${name}"`);
  return node;
}

function getPlace({ position: { x, y, z } }: Object3D): FieldPoint {
  return { x, y, z };
}

function readCamera(places: Object3D, key: string): PenaltyFraming {
  const camera = places.userData[key] as { position: number[]; target: number[]; fieldOfView: number } | undefined;
  if (!camera) throw new Error(`The free kick model has no "${key}"`);
  const [positionX, positionY, positionZ] = camera.position;
  const [targetX, targetY, targetZ] = camera.target;
  return {
    position: { x: positionX, y: positionY, z: positionZ },
    target: { x: targetX, y: targetY, z: targetZ },
    fieldOfView: camera.fieldOfView,
  };
}

function readWallPlayer(node: Object3D, index: number): WallPlayer {
  const { clip, delaySeconds } = node.userData as { clip?: string; delaySeconds?: number };
  if (clip === undefined || delaySeconds === undefined) throw new Error(`"${node.name}" of the free kick model does not say what he does`);
  return {
    place: getPlace(node),
    clipName: clip,
    delaySeconds,
    // Over the shoulder that is on the outside of the wall.
    lookBackClipName: node.position.x < 0 ? "wall_look_back_left" : "wall_look_back_right",
    waitingOffsetSeconds: index * WALL_WAITING_OFFSET_SECONDS,
  };
}

/** The places and the cameras come from the file (avatar-source/README-freekick.md). */
export function readFreeKickStage(model: Object3D): KickStage {
  const places = getNode(model, "freekick_places");
  return {
    ballSpot: getPlace(getNode(model, "freekick_ball")),
    framingPresets: { portrait: readCamera(places, "portraitCamera"), landscape: readCamera(places, "landscapeCamera") },
    wall: places.children.filter(({ name }) => name.startsWith(WALL_PLAYER_NAME)).map(readWallPlayer),
  };
}
