import type { Object3D } from "three";

import type { Avatar3dFoot } from "../avatar3d/avatar3dConfig.ts";
import type { FreeKickPlace } from "./freeKickPlace.ts";
import { BALL_SPOT, GOAL_LINE_Z, turnDirection, type FieldPoint } from "./penaltyField.ts";
import { CAMERA_SIDES, PENALTY_FRAMING_PRESETS, type FramingPresets, type PenaltyFraming } from "./penaltyFraming.ts";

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

/** The kick that the curves of the ball in the clips were made for: in front of the goal, meters from the ball to the goal line and to the wall. */
export type DesignedKick = { ballDistance: number; wallDistance: number };

/** Where a kick happens: what changes from one kind of kick to another in the same stadium. */
export type KickStage = {
  ballSpot: FieldPoint;
  framingPresets: FramingPresets;
  wall: readonly WallPlayer[];
  // null when the kick is always taken from the same spot.
  designedKick: DesignedKick | null;
};

export const PENALTY_STAGE: KickStage = { ballSpot: BALL_SPOT, framingPresets: PENALTY_FRAMING_PRESETS, wall: [], designedKick: null };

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
  const ballSpot = getPlace(getNode(model, "freekick_ball"));
  const wall = places.children.filter(({ name }) => name.startsWith(WALL_PLAYER_NAME)).map(readWallPlayer);
  if (wall.length === 0) throw new Error("The free kick model has no wall");
  return {
    ballSpot,
    framingPresets: { portrait: readCamera(places, "portraitCamera"), landscape: readCamera(places, "landscapeCamera") },
    wall,
    designedKick: { ballDistance: ballSpot.z - GOAL_LINE_Z, wallDistance: ballSpot.z - wall[0].place.z },
  };
}

/**
 * Moves the ball, the wall and the cameras together, as one rigid group, to the place of this kick: along the line to the
 * middle of the goal, and then around it. The kicker follows the ball (getKickerPlace), and the goal stays where it is.
 */
export function moveKickStage(stage: KickStage, { angle, distance }: FreeKickPlace, dominantFoot: Avatar3dFoot): KickStage {
  const distanceChange = distance - (stage.ballSpot.z - GOAL_LINE_Z);
  const movePoint = ({ x, y, z }: FieldPoint, turnAngle: number): FieldPoint => {
    const fromGoal = turnDirection({ x, y, z: z - GOAL_LINE_Z + distanceChange }, turnAngle);
    return { ...fromGoal, z: fromGoal.z + GOAL_LINE_Z };
  };
  // The presets are the ones of a right-footed kicker, and getPenaltyFraming mirrors them for a left-footed one. That also
  // mirrors their angle, so the others have to be on the mirrored side too.
  const moveCamera = (framing: PenaltyFraming): PenaltyFraming => ({
    ...framing,
    position: movePoint(framing.position, angle),
    target: movePoint(framing.target, angle),
  });
  const footAngle = angle * CAMERA_SIDES[dominantFoot];
  return {
    ...stage,
    ballSpot: movePoint(stage.ballSpot, footAngle),
    framingPresets: { portrait: moveCamera(stage.framingPresets.portrait), landscape: moveCamera(stage.framingPresets.landscape) },
    wall: stage.wall.map((player) => ({ ...player, place: movePoint(player.place, footAngle) })),
  };
}
