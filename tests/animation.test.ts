import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { aimBone, seedChain, solveIk } from '../src/components/3d/animation/ik';
import { remapTime, type TimeKey } from '../src/components/3d/animation/time';
import { ballistic, landingTime, VerletBody } from '../src/components/3d/animation/verlet';
import { erodedHeights } from '../src/components/3d/depot/erosion';

const LENGTHS = [2, 1.5, 1];
const chain = (target: THREE.Vector3) => {
  const joints = [0, 1, 2, 3].map(() => new THREE.Vector3(1, 2, 3));
  seedChain(joints, target, new THREE.Vector3(0, 1, 0));
  return joints;
};
const bones = (j: THREE.Vector3[]) => LENGTHS.map((_, i) => j[i].distanceTo(j[i + 1]));

describe('inverse kinematics', () => {
  it('puts the tip on a reachable target without stretching a bone or moving the root', () => {
    for (const t of [[3, 3, 4], [2, 4.5, 3], [-1, 1, 2], [2, 2, 3.5]]) {
      const target = new THREE.Vector3(...t);
      const j = chain(target);
      expect(solveIk(j, LENGTHS, target)).toBeLessThan(0.01);
      bones(j).forEach((l, i) => expect(l).toBeCloseTo(LENGTHS[i], 4));
      expect(j[0].toArray()).toEqual([1, 2, 3]);
    }
  });

  it('stretches straight at a target out of reach and reports what is missing', () => {
    const target = new THREE.Vector3(11, 2, 3);
    const j = chain(target);
    expect(solveIk(j, LENGTHS, target)).toBeCloseTo(5.5, 5);
    expect(j[3].x).toBeCloseTo(5.5, 5);
  });

  it('gives the same pose for the same target, whatever came before', () => {
    const target = new THREE.Vector3(3, 3, 4);
    const a = chain(target);
    const b = chain(target);
    solveIk(a, LENGTHS, target);
    solveIk(b, LENGTHS, target);
    expect(a.map((v) => v.toArray())).toEqual(b.map((v) => v.toArray()));
  });

  it('lays a part along its bone', () => {
    const o = new THREE.Object3D();
    aimBone(o, new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 4));
    o.updateMatrixWorld();
    const tip = new THREE.Vector3(3, 0, 0).applyMatrix4(o.matrixWorld);
    expect(tip.distanceTo(new THREE.Vector3(1, 1, 4))).toBeLessThan(1e-6);
  });
});

describe('time remapping', () => {
  const keys: TimeKey[] = [[0, 0], [2, 1], [4, 1], [5, 4]];

  it('passes through its keys, clamps outside them and holds on flat ones', () => {
    for (const [t, v] of keys) expect(remapTime(t, keys)).toBeCloseTo(v, 9);
    expect(remapTime(-1, keys)).toBe(0);
    expect(remapTime(99, keys)).toBe(4);
    expect(remapTime(3, keys)).toBeCloseTo(1, 9);
  });

  it('never runs backwards', () => {
    let last = -1;
    for (let t = 0; t <= 5; t += 0.01) {
      const v = remapTime(t, keys);
      expect(v).toBeGreaterThanOrEqual(last - 1e-9);
      last = v;
    }
  });
});

describe('cloth, strands and slung loads', () => {
  const hang = (frame: number) => {
    const b = new VerletBody(5);
    for (let i = 0; i < 5; i++) b.set(i, i * 0.2, 0, 0);
    b.pin(0);
    for (let i = 0; i < 4; i++) b.link(i, i + 1);
    for (let t = 0; t < 12; t += frame) b.advance(frame, (_, a) => ((a[0] = 0), (a[1] = -9.81), (a[2] = 0)), 0.03, 30);
    return b.pos;
  };

  it('hangs below its pin, at its own length', () => {
    const p = hang(1 / 60);
    expect([p[0], p[1], p[2]]).toEqual([0, 0, 0]);
    expect(Math.abs(p[12])).toBeLessThan(0.05);
    expect(p[13]).toBeLessThan(-0.77);
    expect(p[13]).toBeGreaterThan(-0.85);
  });

  it('settles the same way at 30 and 120 images per second', () => {
    const slow = hang(1 / 30);
    const fast = hang(1 / 120);
    slow.forEach((v, i) => expect(Math.abs(v - fast[i])).toBeLessThan(0.05));
  });

  it('lands a thrown chip on the floor at the announced time', () => {
    const t = landingTime(1.2, 2, 0.1);
    expect(t).toBeGreaterThan(0);
    expect(ballistic(1.2, 2, t, true)).toBeCloseTo(0.1, 6);
    expect(ballistic(0, 3, 2)).toBe(6);
  });
});

describe('eroded ground', () => {
  it('is repeatable, bounded and actually uneven', () => {
    const a = erodedHeights(48, 5);
    expect(a).toHaveLength(48 * 48);
    expect(Array.from(a)).toEqual(Array.from(erodedHeights(48, 5)));
    expect(Math.min(...a)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...a)).toBeLessThanOrEqual(1);
    expect(Math.max(...a) - Math.min(...a)).toBeGreaterThan(0.5);
    expect(Array.from(erodedHeights(48, 6))).not.toEqual(Array.from(a));
  });
});
