import assert from "node:assert/strict";
import { test } from "node:test";

import {
  FARTHEST_FREE_KICK_DISTANCE,
  getNearestFreeKickDistance,
  LARGEST_FREE_KICK_ANGLE,
  pickFreeKickPlace,
  type FreeKickPlace,
  type RandomSource,
} from "./freeKickPlace.ts";
import { BALL_RADIUS, PENALTY_AREA_DEPTH } from "./penaltyField.ts";

const ALMOST_ONE = 1 - Number.EPSILON / 2;

/** Gives these numbers, one after the other, and starts again. */
function createFixedSource(...numbers: number[]): RandomSource {
  let count = 0;
  return () => numbers[count++ % numbers.length];
}

function isInsideOfLimits({ angle, distance }: FreeKickPlace): boolean {
  const isOutsideOfPenaltyArea = distance * Math.cos(angle) - BALL_RADIUS > PENALTY_AREA_DEPTH;
  return Math.abs(angle) <= LARGEST_FREE_KICK_ANGLE + 1e-9 && isOutsideOfPenaltyArea && distance <= FARTHEST_FREE_KICK_DISTANCE + 1e-9;
}

test("free kick place: the lowest and the highest random numbers are the limits", () => {
  const { distance: nearestDistance, angle: leftAngle } = pickFreeKickPlace(createFixedSource(0));
  assert.equal(leftAngle, -LARGEST_FREE_KICK_ANGLE);
  assert.equal(nearestDistance, getNearestFreeKickDistance(LARGEST_FREE_KICK_ANGLE));
  const { distance: farthestDistance, angle: rightAngle } = pickFreeKickPlace(createFixedSource(ALMOST_ONE));
  assert.ok(Math.abs(rightAngle - LARGEST_FREE_KICK_ANGLE) < 1e-9);
  assert.ok(Math.abs(farthestDistance - FARTHEST_FREE_KICK_DISTANCE) < 1e-9);
  assert.deepEqual(pickFreeKickPlace(createFixedSource(0.5, 0)), { angle: 0, distance: 17 });
  for (const angleNumber of [0, 0.25, 0.5, 0.75, ALMOST_ONE]) {
    for (const distanceNumber of [0, 0.5, ALMOST_ONE]) {
      assert.ok(isInsideOfLimits(pickFreeKickPlace(createFixedSource(angleNumber, distanceNumber))), `${angleNumber} ${distanceNumber}`);
    }
  }
});

test("free kick place: the same random numbers give the same place, and others another one", () => {
  assert.deepEqual(pickFreeKickPlace(createFixedSource(0.2, 0.7)), pickFreeKickPlace(createFixedSource(0.2, 0.7)));
  const source = createFixedSource(0.2, 0.7, 0.6, 0.1);
  const first = pickFreeKickPlace(source);
  const second = pickFreeKickPlace(source);
  assert.notEqual(first.angle, second.angle);
  assert.notEqual(first.distance, second.distance);
});

test("free kick place: changes from kick to kick, inside of the limits", () => {
  const places = Array.from({ length: 200 }, () => pickFreeKickPlace());
  assert.ok(places.every(isInsideOfLimits));
  assert.ok(new Set(places.map(({ angle }) => angle)).size > 100);
  assert.ok(new Set(places.map(({ distance }) => distance)).size > 100);
});

test("free kick place: a forced side only replaces the angle", () => {
  assert.equal(pickFreeKickPlace(createFixedSource(0.9, 0.5), "left").angle, -LARGEST_FREE_KICK_ANGLE);
  assert.equal(pickFreeKickPlace(createFixedSource(0.9, 0.5), "center").angle, 0);
  assert.equal(pickFreeKickPlace(createFixedSource(0.1, 0.5), "right").angle, LARGEST_FREE_KICK_ANGLE);
  assert.notEqual(pickFreeKickPlace(createFixedSource(0.9, 0.5), "left").distance, pickFreeKickPlace(createFixedSource(0.9, 0.6), "left").distance);
});
