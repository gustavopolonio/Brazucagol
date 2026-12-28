"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { GOAL_LINE_Z } from "../penaltyField";

const GRASS_COLORS = ["#3f9d2c", "#378f26"];
const LINE_COLOR = "#f3f8ee";
const LINE_WIDTH = 0.12;
const LINE_HEIGHT = 0.004;
const GRASS_STRIPE_DEPTH = 2.75;
const GRASS_HALF_WIDTH = 34;
const GRASS_NEAR_Z = 11;
const GRASS_FAR_Z = GOAL_LINE_Z - 11;
// Official sizes.
const GOAL_AREA = { halfWidth: 9.16, depth: 5.5 };
const PENALTY_AREA = { halfWidth: 20.16, depth: 16.5 };
const SPOT_RADIUS = 0.11;
const SPOT_SEGMENTS = 20;

/** The whole pitch is one mesh with painted triangles: a single draw call and no texture. */
function createPitchGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const paint = new THREE.Color();

  function addTriangle(corners: [number, number][], height: number, color: string) {
    paint.set(color);
    for (const [cornerX, cornerZ] of corners) {
      positions.push(cornerX, height, cornerZ);
      colors.push(paint.r, paint.g, paint.b);
    }
  }

  function addRectangle(left: number, right: number, far: number, near: number, height: number, color: string) {
    addTriangle([[left, far], [left, near], [right, near]], height, color);
    addTriangle([[left, far], [right, near], [right, far]], height, color);
  }

  function addArea({ halfWidth, depth }: { halfWidth: number; depth: number }) {
    const nearZ = GOAL_LINE_Z + depth;
    addRectangle(-halfWidth, halfWidth, nearZ - LINE_WIDTH, nearZ, LINE_HEIGHT, LINE_COLOR);
    addRectangle(-halfWidth, -halfWidth + LINE_WIDTH, GOAL_LINE_Z, nearZ, LINE_HEIGHT, LINE_COLOR);
    addRectangle(halfWidth - LINE_WIDTH, halfWidth, GOAL_LINE_Z, nearZ, LINE_HEIGHT, LINE_COLOR);
  }

  // The stripes start at the goal line.
  const firstStripe = Math.floor((GRASS_FAR_Z - GOAL_LINE_Z) / GRASS_STRIPE_DEPTH);
  const lastStripe = Math.ceil((GRASS_NEAR_Z - GOAL_LINE_Z) / GRASS_STRIPE_DEPTH);
  for (let stripe = firstStripe; stripe < lastStripe; stripe += 1) {
    const farZ = GOAL_LINE_Z + stripe * GRASS_STRIPE_DEPTH;
    addRectangle(-GRASS_HALF_WIDTH, GRASS_HALF_WIDTH, farZ, farZ + GRASS_STRIPE_DEPTH, 0, GRASS_COLORS[Math.abs(stripe) % GRASS_COLORS.length]);
  }
  addRectangle(-GRASS_HALF_WIDTH, GRASS_HALF_WIDTH, GOAL_LINE_Z - LINE_WIDTH / 2, GOAL_LINE_Z + LINE_WIDTH / 2, LINE_HEIGHT, LINE_COLOR);
  addArea(GOAL_AREA);
  addArea(PENALTY_AREA);
  for (let segment = 0; segment < SPOT_SEGMENTS; segment += 1) {
    const getCorner = (corner: number): [number, number] => {
      const angle = (corner / SPOT_SEGMENTS) * Math.PI * 2;
      return [Math.sin(angle) * SPOT_RADIUS, Math.cos(angle) * SPOT_RADIUS];
    };
    addTriangle([[0, 0], getCorner(segment), getCorner(segment + 1)], LINE_HEIGHT, LINE_COLOR);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function Pitch() {
  const geometry = useMemo(() => createPitchGeometry(), []);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial toneMapped={false} vertexColors />
    </mesh>
  );
}
