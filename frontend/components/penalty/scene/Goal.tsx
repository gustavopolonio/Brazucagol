"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";

import { getBallState } from "../ballMotion";
import { GOAL_DEPTH, GOAL_HALF_WIDTH, GOAL_HEIGHT, GOAL_LINE_Z, POST_RADIUS } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

const NET_TEXTURE_SIZE = 64;
const NET_LINE_WIDTH = 5;
// Meters of each square of the net.
const NET_SQUARE = 0.2;
const BACK_NET_COLUMNS = 28;
const BACK_NET_ROWS = 10;
// How the net gives way where the ball hits it.
const BULGE_DEPTH = 0.6;
const BULGE_RADIUS = 0.95;
const BULGE_START_SPEED = 22;
const BULGE_END_SPEED = 3.2;

function createNetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = NET_TEXTURE_SIZE;
  canvas.height = NET_TEXTURE_SIZE;
  const context = canvas.getContext("2d");
  if (context) {
    // White without alpha, so the smoothed lines do not turn dark.
    context.fillStyle = "rgba(255, 255, 255, 0.01)";
    context.fillRect(0, 0, NET_TEXTURE_SIZE, NET_TEXTURE_SIZE);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, NET_TEXTURE_SIZE, NET_LINE_WIDTH);
    context.fillRect(0, 0, NET_LINE_WIDTH, NET_TEXTURE_SIZE);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A flat piece of net whose squares always have the same size. */
function createNetPanel(width: number, height: number, columns = 1, rows = 1): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(width, height, columns, rows);
  const coordinates = geometry.getAttribute("uv");
  for (let index = 0; index < coordinates.count; index += 1) {
    coordinates.setXY(index, (coordinates.getX(index) * width) / NET_SQUARE, (coordinates.getY(index) * height) / NET_SQUARE);
  }
  return geometry;
}

// PLACEHOLDER: simple posts and net until the goal model exists (#105).
export function Goal({ sequenceRef }: Readonly<{ sequenceRef: RefObject<PenaltySequence> }>) {
  const wasBulgingRef = useRef(false);
  const backNetRef = useRef<THREE.Mesh<THREE.PlaneGeometry>>(null);
  const netTexture = useMemo(() => createNetTexture(), []);
  const netMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ map: netTexture, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    [netTexture],
  );
  const backNet = useMemo(() => createNetPanel(GOAL_HALF_WIDTH * 2, GOAL_HEIGHT, BACK_NET_COLUMNS, BACK_NET_ROWS), []);
  const sideNet = useMemo(() => createNetPanel(GOAL_DEPTH, GOAL_HEIGHT), []);
  const topNet = useMemo(() => createNetPanel(GOAL_HALF_WIDTH * 2, GOAL_DEPTH), []);

  useEffect(() => {
    return () => {
      netTexture.dispose();
      netMaterial.dispose();
      [backNet, sideNet, topNet].forEach((geometry) => geometry.dispose());
    };
  }, [backNet, netMaterial, netTexture, sideNet, topNet]);

  useFrame(() => {
    const geometry = backNetRef.current?.geometry;
    if (!geometry) return;
    const { netSeconds, position: ball } = getBallState(sequenceRef.current);
    if (netSeconds === null && !wasBulgingRef.current) return;
    const strength = netSeconds === null ? 0 : (1 - Math.exp(-BULGE_START_SPEED * netSeconds)) * Math.exp(-BULGE_END_SPEED * netSeconds);
    const vertices = geometry.getAttribute("position");
    for (let index = 0; index < vertices.count; index += 1) {
      const horizontal = vertices.getX(index) - ball.x;
      const vertical = vertices.getY(index) + GOAL_HEIGHT / 2 - ball.y;
      const nearness = Math.exp(-(horizontal * horizontal + vertical * vertical) / (BULGE_RADIUS * BULGE_RADIUS));
      vertices.setZ(index, -BULGE_DEPTH * strength * nearness);
    }
    vertices.needsUpdate = true;
    wasBulgingRef.current = netSeconds !== null;
  });

  return (
    <group position={[0, 0, GOAL_LINE_Z]}>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (GOAL_HALF_WIDTH + POST_RADIUS), GOAL_HEIGHT / 2, 0]}>
          <cylinderGeometry args={[POST_RADIUS, POST_RADIUS, GOAL_HEIGHT, 12]} />
          <meshLambertMaterial color="#ffffff" />
        </mesh>
      ))}
      <mesh position={[0, GOAL_HEIGHT + POST_RADIUS, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[POST_RADIUS, POST_RADIUS, GOAL_HALF_WIDTH * 2 + POST_RADIUS * 4, 12]} />
        <meshLambertMaterial color="#ffffff" />
      </mesh>
      <mesh geometry={backNet} material={netMaterial} position={[0, GOAL_HEIGHT / 2, -GOAL_DEPTH]} ref={backNetRef} />
      {[-1, 1].map((side) => (
        <mesh geometry={sideNet} key={side} material={netMaterial} position={[side * GOAL_HALF_WIDTH, GOAL_HEIGHT / 2, -GOAL_DEPTH / 2]} rotation={[0, Math.PI / 2, 0]} />
      ))}
      <mesh geometry={topNet} material={netMaterial} position={[0, GOAL_HEIGHT, -GOAL_DEPTH / 2]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}
