"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";

import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import { getBallState, getNetHit } from "../ballMotion";
import type { FieldPoint } from "../penaltyField";
import type { PenaltySequence } from "../penaltySequence";

import { usePenaltyPart } from "./penaltyModel";

function moveNet({ morphTargetDictionary, morphTargetInfluences }: THREE.Mesh, hit: ReturnType<typeof getNetHit>) {
  if (!morphTargetDictionary || !morphTargetInfluences) return;
  for (const [morphName, morphIndex] of Object.entries(morphTargetDictionary)) {
    morphTargetInfluences[morphIndex] = hit?.morphName === morphName ? hit.strength : 0;
  }
}

type GoalProps = {
  sequenceRef: RefObject<PenaltySequence>;
  ballSpot: FieldPoint;
  quality: Avatar3dQuality;
};

export function Goal({ sequenceRef, ballSpot, quality }: Readonly<GoalProps>) {
  const goal = usePenaltyPart("goal", quality);
  const netRef = useRef<THREE.Mesh | null>(null);

  useEffect(() => {
    const net = goal.getObjectByName("GoalNet");
    netRef.current = net instanceof THREE.Mesh ? net : null;
  }, [goal]);

  useFrame(() => {
    if (netRef.current) moveNet(netRef.current, getNetHit(getBallState(sequenceRef.current, ballSpot)));
  });

  return <primitive object={goal} />;
}
