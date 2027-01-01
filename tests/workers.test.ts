import { describe, expect, it } from 'vitest';
import { CARRY_PERIOD, newPose, newSkeleton, poseWorker, solveSkeleton } from '../src/components/3d/animation/worker';
import { CARRY, WORKERS, ZONES } from '../src/config/depotLayout';
import { products } from '../src/data/products';
import { buildDepotWorld } from '../src/utils/depotWorld';

const world = buildDepotWorld(Object.fromEntries(products.map((p) => [p.id, p])));
const people = WORKERS.map((w, i) => ({ ...w, who: w.job === 'carry' ? i : 0 }));

describe('workers', () => {
  it.each(people)('$id reaches what the hands and feet aim at, without jumps', ({ job, who }) => {
    const p = newPose();
    const k = newSkeleton();
    let worst = { miss: 0, t: 0 };
    let last: number[] | null = null;
    for (let t = 0; t < 70; t += 1 / 30) {
      solveSkeleton(k, poseWorker(p, job, t, who));
      if (k.miss > worst.miss) worst = { miss: k.miss, t };
      const now = [...k.arms, ...k.legs].flatMap((j) => j.flatMap((q) => q.toArray()));
      expect(now.every(Number.isFinite)).toBe(true);
      // elbows and wrists: under 6 m/s in body space
      if (last) now.forEach((n, i) => expect(Math.abs(n - last![i]), `jump at ${t.toFixed(2)} s`).toBeLessThan(0.2));
      last = now;
      for (const f of p.feet) expect(f.y).toBeGreaterThan(0.08);
    }
    expect(worst.miss, `at ${worst.t.toFixed(2)} s`).toBeLessThan(0.03);
  });

  it('the carriers stay on their track and keep the board between them', () => {
    const a = newPose();
    const b = newPose();
    for (let t = 0; t < CARRY_PERIOD; t += 0.1) {
      poseWorker(a, 'carry', t, 0);
      poseWorker(b, 'carry', t, 1);
      expect(Math.abs(a.z - b.z)).toBeCloseTo(2.3, 5);
      expect(Math.max(a.z, b.z)).toBeLessThan(CARRY.z0 + 1.3);
      expect(Math.min(a.z, b.z)).toBeGreaterThan(CARRY.z1 - 1.3);
      for (const c of world.colliders) {
        if (c.id.startsWith('trestles')) continue;
        for (const q of [a, b]) expect(q.x > c.minX - 0.25 && q.x < c.maxX + 0.25 && q.z > c.minZ - 0.25 && q.z < c.maxZ + 0.25, c.id).toBe(false);
      }
    }
  });

  it('nobody stands inside stock, walls or a guidance point', () => {
    for (const w of people.filter((q) => q.job !== 'carry')) {
      for (const c of world.colliders) if (c.id !== w.id) expect(w.x > c.minX - 0.15 && w.x < c.maxX + 0.15 && w.z > c.minZ - 0.15 && w.z < c.maxZ + 0.15, `${w.id} in ${c.id}`).toBe(false);
      for (const z of ZONES) expect(Math.hypot(z.anchor.x - w.x, z.anchor.z - w.z)).toBeGreaterThan(0.8);
    }
  });
});
