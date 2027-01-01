import * as THREE from 'three';
import { CARRY, type WorkerJob } from '../../../config/depotLayout';
import { seedChain, solveIk } from './ik';
import { type TimeKey, remapTime } from './time';

/**
 * How people move. A pose only says where the hips, hands and feet are and how
 * the back and head turn; inverse kinematics finds the elbows and knees.
 * Body space: +z ahead, +x to the person's left, y up, ground at 0. Index 0 = left.
 */
export interface Pose {
  x: number;
  z: number;
  yaw: number;
  hip: THREE.Vector3;
  torso: THREE.Euler;
  head: THREE.Euler;
  /** wrists */
  hands: [THREE.Vector3, THREE.Vector3];
  /** where the palms face */
  palms: [THREE.Vector3, THREE.Vector3];
  /** ankles */
  feet: [THREE.Vector3, THREE.Vector3];
  /** heel up (+) or toes up (−) */
  roll: [number, number];
  /** tool held, from its working end to its grip */
  tool: [THREE.Vector3, THREE.Vector3];
  /** how full the shovel is, 0..1, and how far what fell from it has dropped (m) */
  load: number;
  drop: number;
}

export const BODY = {
  hip: 0.955,
  ankle: 0.09,
  thigh: 0.43,
  shin: 0.42,
  upperArm: 0.29,
  forearm: 0.27,
  shoulder: [0.172, 0.432] as const,
  hipJoint: 0.095,
  neck: 0.52,
};
/** Both the crane and the man guiding it start with the depot, and repeat together. */
const CRANE_PERIOD = 31.5;
export const SHOVEL = 1.12;

const v = () => new THREE.Vector3();
export const newPose = (): Pose => ({
  x: 0,
  z: 0,
  yaw: 0,
  hip: v(),
  torso: new THREE.Euler(0, 0, 0, 'YXZ'),
  head: new THREE.Euler(0, 0, 0, 'YXZ'),
  hands: [v(), v()],
  palms: [v(), v()],
  feet: [v(), v()],
  roll: [0, 0],
  tool: [v(), v()],
  load: 0,
  drop: 0,
});

const soft = THREE.MathUtils.smoothstep;
const { sin, cos, PI } = Math;
const side = (i: number) => (i ? -1 : 1);

/** Standing at ease: breathing, weight moving from one leg to the other, a look around. */
function stand(p: Pose, t: number) {
  const sway = sin(t * 0.45);
  p.hip.set(sway * 0.022, BODY.hip + sin(t * 1.6) * 0.003, 0);
  p.torso.set(0.02 + sin(t * 1.6) * 0.008, sin(t * 0.31) * 0.06, -sway * 0.03);
  p.head.set(0.02, sin(t * 0.37) * 0.25 * soft(sin(t * 0.21), -0.2, 0.6), 0);
  for (let i = 0; i < 2; i++) {
    const s = side(i);
    p.hands[i].set(s * 0.25, 0.87 + sway * s * 0.006, 0.07);
    p.palms[i].set(-s, 0, 0);
    p.feet[i].set(s * 0.12, BODY.ankle, s * 0.03);
    p.roll[i] = 0;
  }
  p.load = 0;
  p.drop = 0;
}

const STRIDE = 0.94;
/** Feet stay planted while the body passes over them. `d` = distance walked, `k` = 0 standing … 1 in full stride. */
function walk(p: Pose, d: number, k: number, offset: number) {
  for (let i = 0; i < 2; i++) {
    const ph = d / STRIDE + offset + i * 0.5;
    const f = ph - Math.floor(ph);
    const q = Math.max(0, (f - 0.62) / 0.38);
    const ahead = f < 0.62 ? 0.31 - f : -0.31 + 0.62 * soft(q, 0, 1);
    p.feet[i].z = THREE.MathUtils.lerp(p.feet[i].z, ahead * STRIDE, k);
    p.roll[i] = k * (0.55 * soft(f, 0.42, 0.64) * (1 - soft(f, 0.7, 0.88)) - 0.22 * soft(f, 0.82, 0.96) * (1 - soft(f, 0.99, 1)));
    p.feet[i].y = BODY.ankle + k * (sin(q * PI) * 0.09 + Math.max(0, p.roll[i]) * 0.1);
  }
  const step = (d / STRIDE + offset) * 2 * PI;
  p.hip.y += k * (-0.03 + 0.012 * cos(step * 2 - 0.6));
  p.hip.x += k * 0.02 * sin(step + 0.9);
  p.torso.y += k * 0.05 * cos(step);
}

// ---------------------------------------------------------------- carrying

const HALF = 17;
/** Seconds of one way: reach, lift, walk, lower, let go, turn round, rest. */
const LIFT: readonly TimeKey[] = [[1, 0], [1.9, 1], [12.2, 1], [13.2, 0]];
const GRIP: readonly TimeKey[] = [[0.2, 0], [1, 1], [13.2, 1], [13.9, 0]];
const WALK: readonly TimeKey[] = [[2, 0], [3, 0.06], [11, 0.94], [12, 1]];
const TURN: readonly TimeKey[] = [[14.1, 0], [15.7, 1]];
const SPAN = Math.abs(CARRY.z1 - CARRY.z0);
export const CARRY_PERIOD = HALF * 2;
const BESIDE = 0.35;

/** Height (underside) and middle of the board at time t. */
export function carriedBoard(t: number) {
  const back = t % CARRY_PERIOD >= HALF;
  const u = t % HALF;
  const k = remapTime(u, WALK);
  return { y: CARRY.rest + 0.13 * remapTime(u, LIFT), z: THREE.MathUtils.lerp(CARRY.z0, CARRY.z1, back ? 1 - k : k) };
}

function carry(p: Pose, t: number, who: number) {
  stand(p, t + who * 7);
  const back = t % CARRY_PERIOD >= HALF;
  const u = t % HALF;
  const board = carriedBoard(t);
  const turn = remapTime(u, TURN);
  const grip = remapTime(u, GRIP);
  const d = remapTime(u, WALK) * SPAN;
  // the board is on their left on the way out, on their right on the way back
  const s = back ? -1 : 1;
  p.x = CARRY.x + BESIDE;
  p.z = board.z + (who ? 1.15 : -1.15);
  p.yaw = back ? -PI * turn : PI + PI * turn;
  walk(p, d, soft(d, 0, 0.45) * (1 - soft(d, SPAN - 0.45, SPAN)), who * 0.5);
  // small steps while turning round
  const shuffle = soft(turn, 0, 0.1) * (1 - soft(turn, 0.9, 1));
  for (let i = 0; i < 2; i++) p.feet[i].y += Math.max(0, sin(turn * PI * 4 + i * PI)) * 0.05 * shuffle;

  const low = 1 - remapTime(u, LIFT);
  p.hip.y -= grip * (0.015 + low * 0.07);
  p.torso.x += grip * (0.12 + low * 0.16);
  p.torso.y += grip * s * 0.55;
  p.torso.z += grip * -s * (0.08 + low * 0.05);
  p.head.y -= grip * s * 0.45;
  p.head.x += grip * low * 0.25;
  for (let i = 0; i < 2; i++) {
    const near = side(i) === s;
    // near hand under the board, far hand across the body and over its edge
    grab.set(s * (BESIDE - 0.11), board.y + (near ? -0.03 : 0.11), near ? 0.04 : 0.22);
    p.hands[i].lerp(grab, grip);
    p.palms[i].lerp(near ? grab.set(s * 0.6, 0.8, 0) : grab.set(s * 0.6, -0.8, 0.1), grip);
  }
}
const grab = new THREE.Vector3();

// ---------------------------------------------------------------- guiding the crane

const UP: readonly TimeKey[] = [[2, 0], [3.2, 1], [10, 1], [11, 0], [20, 0], [21, 1], [26.5, 1], [27.5, 0]];
const DOWN: readonly TimeKey[] = [[10.3, 0], [11.3, 1], [14.3, 1], [15.3, 0], [27, 0], [28, 1], [31, 1], [31.5, 0]];

function signal(p: Pose, t: number) {
  stand(p, t);
  const c = t % CRANE_PERIOD;
  const up = remapTime(c, UP);
  const down = remapTime(c, DOWN);
  const busy = Math.max(up, down);
  // right arm: turning the hand overhead = hoist, palm pressed down = lower gently
  p.hands[1].lerp(grab.set(-0.3 + cos(t * 4.2) * 0.07, 1.86, 0.14 + sin(t * 4.2) * 0.07), up);
  p.palms[1].lerp(grab.set(0, 0.2, 1), up);
  p.hands[1].lerp(grab.set(-0.42, 1.2 + sin(t * 3.4) * 0.09, 0.36), down);
  p.palms[1].lerp(grab.set(0, -1, 0), down);
  // left hand keeps the radio, brought to the mouth between two lifts
  const talk = (1 - busy) * soft(sin(t * 0.8), -0.1, 0.5);
  p.hands[0].lerp(grab.set(0.2, 1.17, 0.3), 1 - talk);
  p.hands[0].lerp(grab.set(0.1, 1.4, 0.25), talk);
  p.palms[0].set(-0.5, 0, -1);
  p.head.set(-0.22 * up + 0.06 * down, -0.1 * talk, 0);
  p.torso.x -= 0.05 * up;
}

// ---------------------------------------------------------------- filling a bag

const SCOOP = 4.2;
const channel = (...keys: TimeKey[]): readonly TimeKey[] => keys;
/** blade position, grip position, hips down, back bent, back turned, load, fallen */
const DIG = {
  bx: channel([0, 0], [1.5, 0.02], [2.4, 0.5], [2.9, 0.62], [3.3, 0.6], [4.2, 0]),
  by: channel([0, 0.42], [0.55, 0.3], [0.9, 0.31], [1.6, 0.66], [2.4, 0.86], [2.9, 0.76], [3.3, 0.84], [4.2, 0.42]),
  bz: channel([0, 0.78], [0.55, 0.95], [0.9, 1], [1.6, 0.84], [2.4, 0.66], [2.9, 0.5], [3.3, 0.5], [4.2, 0.78]),
  gx: channel([0, -0.2], [1.6, -0.24], [2.6, -0.2], [3.3, -0.2], [4.2, -0.2]),
  gy: channel([0, 0.98], [0.9, 0.86], [1.6, 0.97], [2.5, 1.06], [2.9, 1.12], [4.2, 0.98]),
  gz: channel([0, -0.02], [0.9, 0.16], [1.6, 0.02], [2.6, -0.06], [4.2, -0.02]),
  low: channel([0, 0.04], [0.9, 0.11], [1.7, 0.03], [3.3, 0.02], [4.2, 0.04]),
  bend: channel([0, 0.42], [0.9, 0.78], [1.7, 0.3], [2.8, 0.26], [4.2, 0.42]),
  turn: channel([0, -0.25], [1.5, -0.2], [2.7, 0.42], [3.2, 0.42], [4.2, -0.25]),
  load: channel([0.7, 0], [1, 1], [2.65, 1], [3, 0]),
  drop: channel([2.6, 0], [3, 0.3]),
};

function shovel(p: Pose, t: number) {
  stand(p, t);
  const u = t % SCOOP;
  const k = (c: readonly TimeKey[]) => remapTime(u, c);
  p.hip.set(0.05 * k(DIG.turn), BODY.hip - 0.03 - k(DIG.low), -0.06);
  p.torso.set(k(DIG.bend), k(DIG.turn), 0);
  p.head.set(0.05 - 0.25 * k(DIG.bend), k(DIG.turn) * 0.4, 0);
  p.feet[0].set(0.17, BODY.ankle, 0.2);
  p.feet[1].set(-0.17, BODY.ankle, -0.2);
  const [blade, top] = p.tool;
  blade.set(k(DIG.bx), k(DIG.by), k(DIG.bz));
  top.set(k(DIG.gx), k(DIG.gy), k(DIG.gz));
  // the shaft has one length: the blade goes where the hands allow
  blade.sub(top).setLength(SHOVEL).add(top);
  p.hands[1].copy(top);
  p.hands[0].lerpVectors(blade, top, 0.66);
  p.palms[0].set(0, 1, -0.2);
  p.palms[1].set(0, -1, 0.3);
  p.load = k(DIG.load);
  p.drop = k(DIG.drop);
}

// ---------------------------------------------------------------- the others

function check(p: Pose, t: number) {
  stand(p, t);
  const c = t % 11;
  // writes, then looks up and counts with the pen
  const look = soft(c, 5, 6) * (1 - soft(c, 9.6, 10.6));
  const scan = sin((c - 5) * 1.3);
  p.hands[0].set(0.13, 1.1, 0.27);
  p.palms[0].set(-0.3, 1, -0.3);
  p.hands[1].set(-0.07 + sin(t * 7) * 0.012, 1.19 + sin(t * 11) * 0.006, 0.28);
  p.palms[1].set(0.3, -1, 0);
  p.hands[1].lerp(grab.set(-0.3 + scan * 0.1, 1.28 + sin(c * 2.6) * 0.03, 0.44), look);
  p.head.set(THREE.MathUtils.lerp(0.5, 0.12, look), THREE.MathUtils.lerp(0, -scan * 0.35, look), 0);
  p.torso.x += 0.04;
  p.tool[0].set(0.02, 1.15, 0.37);
  p.tool[1].set(0.02, 1.07, 0.16);
}

function talk(p: Pose, t: number) {
  stand(p, t);
  // speaks for a while, then lets the other man answer
  const say = soft(sin(t * 0.42), -0.25, 0.15);
  p.hands[1].lerp(grab.set(-0.24 + 0.05 * sin(t * 2.1), 1.12 + 0.07 * sin(t * 2.9), 0.34), say);
  p.palms[1].lerp(grab.set(0.3, 0.9, -0.2), say);
  const both = say * soft(sin(t * 0.9), 0.3, 0.8);
  p.hands[0].lerp(grab.set(0.26, 1.1 + 0.06 * sin(t * 2.4), 0.32), both);
  p.palms[0].lerp(grab.set(-0.3, 0.9, -0.2), both);
  p.head.set(0.03 + sin(t * 2.9) * 0.05 * say, sin(t * 0.7) * 0.12, 0);
}

function listen(p: Pose, t: number) {
  stand(p, t);
  // hands joined in front; nods when the foreman has finished
  p.hands[0].set(0.07, 0.95, 0.2);
  p.hands[1].set(-0.07, 0.93, 0.22);
  p.palms[0].set(-0.5, 0.2, -1);
  p.palms[1].set(0.5, 0.2, -1);
  const nod = 1 - soft(sin(t * 0.42), -0.35, 0);
  p.head.set(0.04 + 0.12 * nod * (0.5 - 0.5 * cos(t * 4)), sin(t * 0.33) * 0.15, 0);
}

function tend(p: Pose, t: number) {
  stand(p, t);
  const c = t % 9;
  const bend = 1 - soft(c, 6, 7.2) * (1 - soft(c, 8, 9));
  p.hip.set(0, BODY.hip - 0.05 * bend, -0.16 * bend);
  p.torso.set(0.04 + 0.78 * bend, sin(t * 0.8) * 0.12 * bend, 0);
  p.head.set(0.1 - 0.1 * bend, sin(t * 0.5) * 0.15, 0);
  for (let i = 0; i < 2; i++) {
    const s = side(i);
    const pick = sin(t * 1.9 + i * PI);
    p.hands[i].lerp(grab.set(s * 0.15 + sin(t * 0.8) * 0.06, 0.77 + pick * 0.05, 0.46 + cos(t * 1.9 + i * PI) * 0.05), bend);
    p.palms[i].lerp(grab.set(-s * 0.5, -0.8, 0), bend);
  }
}

/** Fills `p` with what the person is doing at time t (who: 0 or 1 for the pair of carriers). */
export function poseWorker(p: Pose, job: WorkerJob, t: number, who = 0): Pose {
  if (job === 'carry') carry(p, t, who);
  else ({ signal, shovel, check, talk, listen, tend })[job](p, t);
  return p;
}

// ---------------------------------------------------------------- skeleton

const jointsOf = () => [v(), v(), v()];
export const newSkeleton = () => ({
  torso: new THREE.Quaternion(),
  neck: v(),
  head: new THREE.Quaternion(),
  /** shoulder, elbow, wrist */
  arms: [jointsOf(), jointsOf()] as [THREE.Vector3[], THREE.Vector3[]],
  /** hip, knee, ankle */
  legs: [jointsOf(), jointsOf()] as [THREE.Vector3[], THREE.Vector3[]],
  /** longest distance left between a wrist or ankle and its target */
  miss: 0,
});
export type Skeleton = ReturnType<typeof newSkeleton>;
const ARM = [BODY.upperArm, BODY.forearm];
const LEG = [BODY.thigh, BODY.shin];
const bend = v();

export function solveSkeleton(k: Skeleton, p: Pose): Skeleton {
  k.torso.setFromEuler(p.torso);
  k.neck.set(0, BODY.neck, 0).applyQuaternion(k.torso).add(p.hip);
  // the head follows half of the bend of the back: people look where they work, not at their feet
  k.head.setFromEuler(headTurn.set(p.head.x + p.torso.x * 0.5, p.head.y + p.torso.y * 0.6, p.head.z, 'YXZ'));
  k.miss = 0;
  for (let i = 0; i < 2; i++) {
    const s = side(i);
    const arm = k.arms[i];
    arm[0].set(s * BODY.shoulder[0], BODY.shoulder[1], 0).applyQuaternion(k.torso).add(p.hip);
    seedChain(arm, p.hands[i], bend.set(s * 0.12, -0.2, -0.16));
    k.miss = Math.max(k.miss, solveIk(arm, ARM, p.hands[i]));
    const leg = k.legs[i];
    leg[0].set(p.hip.x + s * BODY.hipJoint, p.hip.y - 0.02, p.hip.z);
    seedChain(leg, p.feet[i], bend.set(s * 0.03, 0, 0.25));
    k.miss = Math.max(k.miss, solveIk(leg, LEG, p.feet[i]));
  }
  return k;
}
const headTurn = new THREE.Euler();
