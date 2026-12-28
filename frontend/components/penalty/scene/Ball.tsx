"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";

import { Avatar3dGroundShadow } from "@/components/avatar3d/Avatar3dStudio";

import { getBallState } from "../ballMotion";
import { BALL_RADIUS } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

const TEXTURE_WIDTH = 256;
const TEXTURE_HEIGHT = 128;
const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;
// Cosine of the angle covered by each dark spot.
const SPOT_COSINE = 0.93;
const BALL_WHITE = [250, 250, 250];
const BALL_DARK = [28, 30, 38];
const SHADOW_SCALE = 0.42;
// Over the penalty spot.
const SHADOW_HEIGHT = 0.012;

/** The classic ball: twelve dark spots where a real one has its pentagons. */
function createBallTexture(): THREE.DataTexture {
  const spots = [-1, 1].flatMap((first) => [-GOLDEN_RATIO, GOLDEN_RATIO].flatMap((second) => [
    new THREE.Vector3(0, first, second).normalize(),
    new THREE.Vector3(first, second, 0).normalize(),
    new THREE.Vector3(second, 0, first).normalize(),
  ]));
  const pixels = new Uint8Array(TEXTURE_WIDTH * TEXTURE_HEIGHT * 4);
  const direction = new THREE.Vector3();
  for (let row = 0; row < TEXTURE_HEIGHT; row += 1) {
    for (let column = 0; column < TEXTURE_WIDTH; column += 1) {
      direction.setFromSphericalCoords(1, Math.PI * (1 - (row + 0.5) / TEXTURE_HEIGHT), ((column + 0.5) / TEXTURE_WIDTH - 0.25) * Math.PI * 2);
      const isSpot = spots.some((spot) => spot.dot(direction) > SPOT_COSINE);
      pixels.set([...(isSpot ? BALL_DARK : BALL_WHITE), 255], (row * TEXTURE_WIDTH + column) * 4);
    }
  }
  const texture = new THREE.DataTexture(pixels, TEXTURE_WIDTH, TEXTURE_HEIGHT);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// PLACEHOLDER: a painted sphere until the ball model exists (#105).
export function Ball({ sequenceRef }: Readonly<{ sequenceRef: RefObject<PenaltySequence> }>) {
  const ballRef = useRef<THREE.Mesh>(null);
  const shadowRef = useRef<THREE.Group>(null);
  const texture = useMemo(() => createBallTexture(), []);

  useEffect(() => {
    return () => texture.dispose();
  }, [texture]);

  useFrame(() => {
    const { position, rotation } = getBallState(sequenceRef.current);
    ballRef.current?.position.set(position.x, position.y, position.z);
    ballRef.current?.rotation.set(0.5 - rotation, 0.4, 0);
    shadowRef.current?.position.set(position.x, SHADOW_HEIGHT, position.z);
  });

  return (
    <>
      <mesh ref={ballRef}>
        <sphereGeometry args={[BALL_RADIUS, 24, 16]} />
        <meshLambertMaterial map={texture} />
      </mesh>
      <group ref={shadowRef} scale={SHADOW_SCALE}>
        <Avatar3dGroundShadow />
      </group>
    </>
  );
}
