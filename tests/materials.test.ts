import { beforeEach, describe, expect, it, vi } from 'vitest';

// Drawing is irrelevant here: only which materials get built matters.
const ctx: unknown = new Proxy(() => ctx, { get: (_, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'data' ? new Uint8ClampedArray(4) : ctx), set: () => true });
let fontsLoaded = true;

vi.stubGlobal('document', {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  fonts: { load: async () => ((fontsLoaded = true), []), check: () => fontsLoaded },
});
vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));

/** A fresh module per test: the sets live for the whole session. */
const fresh = async () => {
  vi.resetModules();
  return import('../src/components/3d/materials/materials');
};
type Mats = ReturnType<Awaited<ReturnType<typeof fresh>>['getMaterialsSync']>;

const withRelief = (m: Mats) =>
  [m.woodSide, m.pole, m]
    .flatMap((group) => Object.values(group))
    .flat()
    .filter((x) => (x as { normalMap?: unknown }).normalMap).length;

beforeEach(() => {
  fontsLoaded = true;
});

describe('shared 3D materials', () => {
  it('are the same whether the visitor came through the home page or not', async () => {
    const direct = await (await fresh()).prepareDepotAssets('high', () => {});
    const viaHome = await fresh();
    viaHome.getMaterialsSync('high');
    const after = await viaHome.prepareDepotAssets('high', () => {});
    expect(withRelief(after)).toBe(withRelief(direct));
    expect(withRelief(after)).toBeGreaterThan(12);
    expect(after.shaft.opacity).toBe(direct.shaft.opacity);
    expect(after.skylight.transparent).toBe(true);
  });

  it('are built once per tier and follow the quality', async () => {
    const m = await fresh();
    const full = m.getMaterialsSync('high');
    expect(m.getMaterialsSync('medium')).toBe(full);
    const low = m.getMaterialsSync('low');
    expect(low).not.toBe(full);
    expect(low.woodSide.pine.normalMap).toBeNull();
    expect(low.shaft.opacity).toBe(0);
    expect(m.getCachedMaterials('high')).toBe(full);
  });

  it('can be completed synchronously while the depot is still loading', async () => {
    const m = await fresh();
    const steps: number[] = [];
    const pending = m.prepareDepotAssets('high', (p) => steps.push(p));
    expect(m.getCachedMaterials('high')).toBeNull();
    const now = m.getMaterialsSync('high');
    expect(await pending).toBe(now);
    expect(steps[steps.length - 1]).toBe(1);
  });

  it('redraws lettering that was drawn before the fonts arrived', async () => {
    const m = await fresh();
    fontsLoaded = false;
    const early = m.getMaterialsSync('high').truckDoor.map;
    expect(m.getCachedMaterials('high')).toBeNull();
    const mats = await m.prepareDepotAssets('high', () => {});
    expect(mats.truckDoor.map).not.toBe(early);
    expect(m.getCachedMaterials('high')).toBe(mats);
  });
});
