import * as THREE from "three";

const BONE_AXIS = new THREE.Vector3(0, 1, 0);
const SIDE_AXIS = new THREE.Vector3(1, 0, 0);

/**
 * Moves bones by code on top of the clip that is playing. The mixer only writes a bone when its clip changes it, so this
 * remembers what the clip wanted: otherwise every frame would start from the pose of the frame before.
 */
export class BoneOverlay {
  private readonly clipRotation = new THREE.Quaternion();
  private readonly writtenRotation = new THREE.Quaternion();
  private readonly wantedRotation = new THREE.Quaternion();
  private readonly direction = new THREE.Vector3();
  private readonly wantedDirection = new THREE.Vector3();
  private readonly bone: THREE.Object3D;
  private hasWritten = false;

  constructor(bone: THREE.Object3D) {
    this.bone = bone;
  }

  private readClipRotation() {
    if (!this.hasWritten || !this.bone.quaternion.equals(this.writtenRotation)) this.clipRotation.copy(this.bone.quaternion);
  }

  private write(weight: number) {
    this.bone.quaternion.copy(this.clipRotation).slerp(this.wantedRotation, weight);
    this.writtenRotation.copy(this.bone.quaternion);
    this.hasWritten = true;
  }

  /** Bends a joint around the left-right axis, from the resting pose of the bone. */
  bend(restRotation: THREE.Quaternion, angle: number, weight: number) {
    this.readClipRotation();
    this.wantedRotation.setFromAxisAngle(SIDE_AXIS, angle).multiply(restRotation);
    this.write(weight);
  }

  /** Turns the bone until it points in a direction of its parent. */
  point(x: number, y: number, z: number, weight: number) {
    this.readClipRotation();
    this.direction.copy(BONE_AXIS).applyQuaternion(this.clipRotation);
    this.wantedDirection.set(x, y, z).normalize();
    this.wantedRotation.setFromUnitVectors(this.direction, this.wantedDirection).multiply(this.clipRotation);
    this.write(weight);
  }
}

/** The legs hang from the hips: their bones point down. */
export const HANGING_REST_ROTATION = new THREE.Quaternion(1, 0, 0, 0);
export const STRAIGHT_REST_ROTATION = new THREE.Quaternion();
