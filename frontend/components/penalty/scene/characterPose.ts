import * as THREE from "three";

import { getHeldBallInLeftHand, type ClipPose } from "../penaltyClips.ts";
import { SHADOW_HEIGHT } from "../penaltyField.ts";

/** Puts a character in a pose. The clock of the mixer never runs: the time of every clip comes from the sequence. */
export function poseCharacter(mixer: THREE.AnimationMixer, poses: readonly ClipPose[]) {
  // Every bone goes back to its rest first, also the ones that the clips of this moment do not move.
  mixer.stopAllAction();
  for (const { clip, seconds, weight } of poses) {
    const action = mixer.clipAction(clip).setEffectiveWeight(weight).play();
    action.time = seconds;
  }
  mixer.update(0);
}

/** The clips carry the characters away from the place of their boxes, and three.js would hide them. */
export function keepAlwaysDrawn(character: THREE.Object3D) {
  character.traverse((object) => {
    object.frustumCulled = false;
  });
}

/** The ball between the gloves turns with the hand too. */
export type HeldBall = { position: THREE.Vector3; rotation: THREE.Quaternion };

/** Follows the left hand. A clip that never holds the ball changes nothing. */
export function moveHeldBall(heldBall: HeldBall, character: THREE.Object3D, clip: THREE.AnimationClip) {
  const placeInHand = getHeldBallInLeftHand(clip);
  const leftHand = character.getObjectByName("hand_left");
  if (!placeInHand || !leftHand) return;
  leftHand.getWorldQuaternion(heldBall.rotation);
  leftHand.localToWorld(heldBall.position.set(placeInHand.x, placeInHand.y, placeInHand.z));
}

const hipsPlace = new THREE.Vector3();
const headPlace = new THREE.Vector3();

/** The shadow stays on the grass under the hips and gets longer to the side when the body lies down. */
export function moveShadow(shadow: THREE.Object3D, character: THREE.Object3D) {
  const hips = character.getObjectByName("hips");
  const head = character.getObjectByName("head");
  if (!hips || !head) return;
  hips.getWorldPosition(hipsPlace);
  head.getWorldPosition(headPlace);
  shadow.position.set(hipsPlace.x, SHADOW_HEIGHT, hipsPlace.z);
  shadow.scale.x = 1 + Math.abs(headPlace.x - hipsPlace.x) / hipsPlace.distanceTo(headPlace);
}
