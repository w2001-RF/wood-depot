import * as THREE from 'three';

/**
 * Inverse kinematics for any jointed chain (crane, robot arm, limb…): given where
 * the tip must be, find where the joints go. FABRIK, so it takes any number of
 * bones and needs no rotation limits or matrices.
 *
 * `joints` holds bones + 1 points and is solved in place. joints[0] never moves.
 * The bend follows the starting pose: seed the joints on the side they should
 * bend towards (see `seedChain`) — a chain seeded in a plane stays in it.
 * Out of reach, the chain stretches straight at the target.
 * Returns the distance left between the tip and the target.
 */
export function solveIk(joints: THREE.Vector3[], lengths: number[], target: THREE.Vector3, tolerance = 0.001, maxIterations = 24): number {
  const n = lengths.length;
  const root = joints[0];
  const reach = lengths.reduce((a, b) => a + b, 0);
  const longest = Math.max(...lengths);
  const distance = root.distanceTo(target);

  // too far, or too close for the longest bone to fold back on the others
  if (distance >= reach) {
    dir.subVectors(target, root).normalize();
    for (let i = 0; i < n; i++) joints[i + 1].copy(joints[i]).addScaledVector(dir, lengths[i]);
    return distance - reach;
  }
  goal.copy(target);
  const nearest = 2 * longest - reach;
  if (distance < nearest) {
    dir.subVectors(target, root);
    if (dir.lengthSq() < 1e-12) dir.subVectors(joints[n], root);
    goal.copy(root).addScaledVector(dir.normalize(), nearest);
  }

  base.copy(root);
  // at least one pass: a seeded chain already ends on the target, but with bones of the wrong length
  for (let it = 0; it < maxIterations && (it === 0 || joints[n].distanceTo(goal) > tolerance); it++) {
    joints[n].copy(goal);
    for (let i = n - 1; i >= 0; i--) place(joints[i], joints[i + 1], lengths[i]);
    joints[0].copy(base);
    for (let i = 0; i < n; i++) place(joints[i + 1], joints[i], lengths[i]);
  }
  return joints[n].distanceTo(target);
}

const dir = new THREE.Vector3();
const goal = new THREE.Vector3();
const base = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

/** Slides `p` along the line to `anchor` until it is exactly `length` away. */
function place(p: THREE.Vector3, anchor: THREE.Vector3, length: number) {
  dir.subVectors(p, anchor);
  if (dir.lengthSq() < 1e-12) dir.set(0, 1, 0);
  p.copy(anchor).addScaledVector(dir.normalize(), length);
}

/**
 * Starting pose: an arch from the root to the target, raised towards `bend`.
 * Re-seeding every frame makes the pose depend on the target only, so an
 * animation never drifts and can be resumed at any point.
 */
export function seedChain(joints: THREE.Vector3[], target: THREE.Vector3, bend: THREE.Vector3) {
  const n = joints.length - 1;
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    joints[i].lerpVectors(joints[0], target, k).addScaledVector(bend, Math.sin(k * Math.PI));
  }
}

/** Lays an object modelled along +X (origin at its start) on the bone from a to b. */
export function aimBone(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  dir.subVectors(b, a).normalize();
  o.position.copy(a);
  o.quaternion.setFromUnitVectors(X, dir);
}
