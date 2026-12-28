"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { AD_BOARDS_Z } from "../penaltyField";

const CROWD_TEXTURE_SIZE = 256;
const CROWD_ROWS = 16;
const CROWD_SEATS = 20;
const CROWD_COLORS = ["#f2c21a", "#2f8d10", "#e8ecf4", "#1c3fae", "#b3122b", "#f0b48a", "#8b5a3c", "#26324d"];
const STAND_COLOR = "#16213a";
const STAND_WIDTH = 70;
const STAND_HEIGHT = 7.5;
const STAND_DEPTH = 6;
const BOARD_HEIGHT = 0.85;
const BOARD_WIDTH = 6;
const BOARD_COUNT = 9;
const BOARD_TEXTURE_WIDTH = 512;
const BOARD_TEXTURE_HEIGHT = 72;
const FLOODLIGHT_POSITIONS = [-15, 15];

function createCanvasTexture(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Always the same crowd: the numbers only look random. */
function getScatteredNumber(seed: number): number {
  const wave = Math.sin(seed * 12.9898) * 43758.5453;
  return wave - Math.floor(wave);
}

function createCrowdTexture(): THREE.CanvasTexture {
  const texture = createCanvasTexture(CROWD_TEXTURE_SIZE, CROWD_TEXTURE_SIZE, (context) => {
    context.fillStyle = STAND_COLOR;
    context.fillRect(0, 0, CROWD_TEXTURE_SIZE, CROWD_TEXTURE_SIZE);
    const seatWidth = CROWD_TEXTURE_SIZE / CROWD_SEATS;
    const rowHeight = CROWD_TEXTURE_SIZE / CROWD_ROWS;
    context.globalAlpha = 0.62;
    for (let row = 0; row < CROWD_ROWS; row += 1) {
      for (let seat = 0; seat < CROWD_SEATS; seat += 1) {
        const seed = row * CROWD_SEATS + seat + 1;
        if (getScatteredNumber(seed) < 0.12) continue; // empty seat
        const middleX = (seat + 0.5) * seatWidth;
        const top = (row + 0.18) * rowHeight;
        context.fillStyle = CROWD_COLORS[Math.floor(getScatteredNumber(seed * 3.7) * CROWD_COLORS.length)];
        context.fillRect(middleX - seatWidth * 0.34, top + rowHeight * 0.36, seatWidth * 0.68, rowHeight * 0.46);
        context.fillStyle = getScatteredNumber(seed * 7.1) < 0.5 ? "#c98d66" : "#7a4d33";
        context.beginPath();
        context.arc(middleX, top + rowHeight * 0.2, seatWidth * 0.21, 0, Math.PI * 2);
        context.fill();
      }
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(9, 1);
  return texture;
}

function createBoardTexture(): THREE.CanvasTexture {
  const texture = createCanvasTexture(BOARD_TEXTURE_WIDTH, BOARD_TEXTURE_HEIGHT, (context) => {
    context.fillStyle = "#0f5795";
    context.fillRect(0, 0, BOARD_TEXTURE_WIDTH, BOARD_TEXTURE_HEIGHT);
    context.font = "900 46px 'Trebuchet MS', Verdana, sans-serif";
    context.textBaseline = "middle";
    const brazucaWidth = context.measureText("BRAZUCA").width;
    const left = (BOARD_TEXTURE_WIDTH - brazucaWidth - context.measureText("GOL").width) / 2;
    context.fillStyle = "#ffffff";
    context.fillText("BRAZUCA", left, BOARD_TEXTURE_HEIGHT / 2);
    context.fillStyle = "#ffd539";
    context.fillText("GOL", left + brazucaWidth, BOARD_TEXTURE_HEIGHT / 2);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(BOARD_COUNT, 1);
  return texture;
}

/** A stand full of people, advertising boards and floodlights. The sky is the background of the page behind the canvas. */
export function StadiumBackdrop() {
  const crowdTexture = useMemo(() => createCrowdTexture(), []);
  const boardTexture = useMemo(() => createBoardTexture(), []);

  useEffect(() => {
    return () => crowdTexture.dispose();
  }, [crowdTexture]);

  useEffect(() => {
    return () => boardTexture.dispose();
  }, [boardTexture]);

  const standLean = -Math.atan2(STAND_DEPTH, STAND_HEIGHT);
  const standLength = Math.hypot(STAND_DEPTH, STAND_HEIGHT);

  return (
    <group position={[0, 0, AD_BOARDS_Z]}>
      <mesh position={[0, BOARD_HEIGHT / 2, 0]}>
        <planeGeometry args={[BOARD_WIDTH * BOARD_COUNT, BOARD_HEIGHT]} />
        <meshBasicMaterial map={boardTexture} toneMapped={false} />
      </mesh>
      <mesh position={[0, BOARD_HEIGHT + STAND_HEIGHT / 2 - 0.3, -0.6 - STAND_DEPTH / 2]} rotation={[standLean, 0, 0]}>
        <planeGeometry args={[STAND_WIDTH, standLength]} />
        <meshBasicMaterial map={crowdTexture} toneMapped={false} />
      </mesh>
      <mesh position={[0, BOARD_HEIGHT + STAND_HEIGHT + 0.1, -0.8 - STAND_DEPTH]}>
        <planeGeometry args={[STAND_WIDTH, 0.9]} />
        <meshBasicMaterial color="#0e1729" toneMapped={false} />
      </mesh>
      {FLOODLIGHT_POSITIONS.map((floodlightX) => (
        <group key={floodlightX} position={[floodlightX, 0, -1 - STAND_DEPTH]}>
          <mesh position={[0, 6.5, 0]}>
            <planeGeometry args={[0.28, 13]} />
            <meshBasicMaterial color="#0e1729" toneMapped={false} />
          </mesh>
          <mesh position={[0, 13.4, 0]}>
            <planeGeometry args={[3.2, 1.5]} />
            <meshBasicMaterial color="#fff9dc" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
