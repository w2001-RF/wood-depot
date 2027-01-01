import * as THREE from 'three';
import type { Product, QualityLevel, WoodTone } from '../../../types';
import { withPieceUv } from './boardUv';
import {
  type PbrMaps,
  blockWallTexture,
  charcoalTexture,
  vineLeafTexture,
  concreteTexture,
  corrugatedTexture,
  endGrainTexture,
  groundTexture,
  poleTexture,
  sackTexture,
  shaftTexture,
  surfaceFrom,
  truckDoorTexture,
  truckFrontTexture,
  tyreTexture,
  woodSideTexture,
  wornPaintTexture,
} from './textures';
import { leafMaterial } from './foliage';
import { volumetricShaft } from './volumetric';

/** Shared materials. Generated once per session; every stack reuses them (no per-mesh shader cost). */
export interface DepotMaterials {
  woodSide: Record<WoodTone, THREE.MeshStandardMaterial>;
  woodEnd: Record<WoodTone, THREE.MeshStandardMaterial>;
  pole: Record<WoodTone, THREE.MeshStandardMaterial>;
  concrete: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
  courtyard: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  wallMetal: THREE.MeshStandardMaterial;
  wallBlock: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  paintGreen: THREE.MeshStandardMaterial;
  paintOchre: THREE.MeshStandardMaterial;
  paintWhite: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  amberLight: THREE.MeshStandardMaterial;
  tailLight: THREE.MeshStandardMaterial;
  windscreen: THREE.MeshStandardMaterial;
  tyre: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  skylight: THREE.MeshStandardMaterial;
  film: THREE.MeshStandardMaterial;
  sack5: THREE.MeshStandardMaterial;
  sack15: THREE.MeshStandardMaterial;
  charcoal: THREE.MeshStandardMaterial;
  plant: THREE.MeshStandardMaterial;
  stem: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  palletWood: THREE.MeshStandardMaterial;
  sticker: THREE.MeshStandardMaterial;
  strap: THREE.MeshStandardMaterial;
  truckDoor: THREE.MeshStandardMaterial;
  truckFront: THREE.MeshStandardMaterial;
  shaft: THREE.MeshBasicMaterial;
  paintLine: THREE.MeshStandardMaterial;
}

const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

/** 'high' and 'medium' use the same materials and share one set; only 'low' is lighter. */
type Tier = 'full' | 'low';
const tierOf = (q: QualityLevel): Tier => (q === 'low' ? 'low' : 'full');

/** What a full PBR material adds to its colour; nothing on the light tier. */
const maps = (m: PbrMaps, normalScale = 1): THREE.MeshStandardMaterialParameters =>
  m.surface
    ? { map: m.map, normalMap: m.normal, normalScale: new THREE.Vector2(normalScale, normalScale), aoMap: m.surface, aoMapIntensity: 0.5, roughnessMap: m.surface, roughness: 1, metalnessMap: m.surface, metalness: 1 }
    : { map: m.map };

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

const FONTS = ['800 64px "Big Shoulders Display"', '700 64px "Noto Kufi Arabic"'];
const fontsReady = () => FONTS.every((f) => document.fonts.check(f));

/** Textures with lettering: the only ones that depend on the web fonts. */
const LETTERING = {
  truckDoor: () => truckDoorTexture(),
  truckFront: () => truckFrontTexture(),
  sack5: () => sackTexture(256, '5 kg'),
  sack15: () => sackTexture(256, '15 kg'),
};
type Lettered = keyof typeof LETTERING;

interface MaterialSet {
  mats: DepotMaterials;
  /** in order; each is removed as it runs, so the set is complete once empty */
  steps: Map<string, () => void>;
  /** lettering was drawn before the fonts arrived and must be redrawn */
  letteringStale: boolean;
}

const sets = new Map<Tier, MaterialSet>();

function materialSet(quality: QualityLevel): MaterialSet {
  const tier = tierOf(quality);
  let set = sets.get(tier);
  if (!set) {
    set = createSet(tier);
    sets.set(tier, set);
  }
  return set;
}

const isComplete = (set: MaterialSet) => set.steps.size === 0;

function run(set: MaterialSet, key: string) {
  const step = set.steps.get(key);
  set.steps.delete(key);
  step?.();
}

/**
 * The single recipe for the shared materials. The depot runs it step by step
 * behind its loading screen; a product view only runs the steps of its own wood.
 */
function createSet(tier: Tier): MaterialSet {
  const low = tier === 'low';
  const S = low ? 256 : 512;
  /** colour only on the light tier, all the physical maps otherwise */
  const physical = (map: THREE.CanvasTexture, strength: number, read: Parameters<typeof surfaceFrom>[2]): PbrMaps =>
    low ? { map, normal: null, surface: null } : surfaceFrom(map, strength, read);
  const tones: WoodTone[] = ['pine', 'fir', 'eucalyptus'];
  const steps = new Map<string, () => void>();
  // filled step by step below; complete once every step has run
  const partial = { woodSide: {}, woodEnd: {}, pole: {} } as unknown as DepotMaterials;
  const set: MaterialSet = { mats: partial, steps, letteringStale: false };
  const lettering = (name: Lettered) => {
    if (!fontsReady()) set.letteringStale = true;
    return LETTERING[name]();
  };

  tones.forEach((tone, ti) => {
    steps.set(`side:${tone}`, () => {
      partial.woodSide[tone] = withPieceUv(std({ roughness: 0.84, ...maps(woodSideTexture(tone, S, 100 + ti * 10, !low)) }), 'face');
    });
    steps.set(`round:${tone}`, () => {
      partial.woodEnd[tone] = withPieceUv(std({ map: endGrainTexture(tone, S, 200 + ti), roughness: 0.92 }), 'end');
      partial.pole[tone] = withPieceUv(std({ roughness: 0.85, ...maps(poleTexture(tone, S, 300 + ti, !low)) }), 'face');
    });
  });
  steps.set('burnt', () => {
    // no timber is sold in this tone; should the catalogue ever ask, it is burnt eucalyptus
    for (const [group, kind] of [['woodSide', 'face'], ['woodEnd', 'end'], ['pole', 'face']] as const) {
      const burnt = partial[group].eucalyptus.clone();
      burnt.color.set('#3c3531');
      partial[group].charcoal = withPieceUv(burnt, kind);
    }
  });

  steps.set('floor', () => {
    // trowelled slab: stains are smoother, pits and joints sit lower
    partial.concrete = std({ roughness: 0.78, ...maps(physical(concreteTexture(S), 1.6, (lum) => [lum, 0.5 + lum * 0.45, 0]), 0.8) });
    partial.paintLine = std({ color: '#efe6d4', roughness: 0.7 });
  });
  steps.set('earth', () => {
    const earth = (lum: number): [number, number, number] => [lum, 0.9 + lum * 0.1, 0];
    partial.ground = std({ roughness: 1, ...maps(physical(groundTexture(S), 2.4, earth)) });
    partial.courtyard = std({ roughness: 1, ...maps(physical(groundTexture(S, 23), 2.4, earth)), color: '#d9c9ae' });
  });
  steps.set('shell', () => {
    // the sheet's ribs are a real profile; rust (warm pixels) is rough and no longer metallic
    const sheet = (color: string, ribs: number, metal: number, clean: number, tint: number) =>
      physical(corrugatedTexture(256, color, ribs), 7, (_lum, warmth, u) => {
        const rust = Math.min(1, Math.max(0, (warmth - tint) * 6));
        return [0.5 + 0.4 * Math.sin(u * ribs * Math.PI * 2), clean + rust * 0.35, metal * (1 - rust)];
      });
    partial.roof = std({ roughness: 0.55, metalness: 0.55, ...maps(sheet('#a9aaa4', 12, 0.55, 0.5, 0.05)), side: THREE.DoubleSide });
    partial.wallMetal = std({ roughness: 0.6, metalness: 0.2, ...maps(sheet('#d8cdb8', 14, 0.2, 0.52, 0.16)), side: THREE.DoubleSide });
    partial.wallBlock = std({ roughness: 0.92, ...maps(physical(blockWallTexture(256), 3, (lum) => [lum, 0.84 + lum * 0.14, 0])) });
  });
  steps.set('plain', () => {
    // one worn-paint set, tinted by each material colour; chips show bare metal
    const worn = low ? null : wornPaintTexture(256, 61);
    const paint = (color: string, roughness: number) => withPieceUv(std({ color, roughness, ...(worn && maps(worn)) }), 'box');
    partial.steel = paint('#3b433f', 0.55);
    partial.paintGreen = paint('#21402f', 0.5);
    partial.paintOchre = paint('#c99a2e', 0.45);
    partial.paintWhite = paint('#ece6da', 0.45);
    partial.chrome = std({ color: '#cfd2d2', roughness: 0.16, metalness: 1 });
    partial.headlight = std({ color: '#fff3cf', emissive: '#ffe9b8', emissiveIntensity: 2.4, roughness: 0.3 });
    partial.rubber = std({ color: '#1e1d1c', roughness: 0.92 });
    partial.glass = std({ color: '#2a3b40', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.75 });
    partial.skylight = std({ color: '#fff6e3', emissive: '#fff1d6', emissiveIntensity: 0.9, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    partial.film = std({ color: '#f3f6f1', roughness: 0.25, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    partial.charcoal = withPieceUv(std({ roughness: 0.7, ...maps(charcoalTexture(256, !low), 1.2) }), 'box');
    partial.tyre = std({ roughness: 0.94, ...maps(tyreTexture(!low)) });
    partial.rim = std({ color: '#b9bab4', roughness: 0.42, metalness: 0.75 });
    // glazing seen from outside: a dark mirror of the sky
    partial.windscreen = std({ color: '#0d1517', roughness: 0.05, metalness: 0, envMapIntensity: 1.6 });
    partial.amberLight = std({ color: '#ff9d2e', emissive: '#ff8a1a', emissiveIntensity: 1.3, roughness: 0.35 });
    partial.tailLight = std({ color: '#b3201a', emissive: '#d0160f', emissiveIntensity: 0.9, roughness: 0.35 });
    partial.plant = leafMaterial(vineLeafTexture(), !low);
    partial.stem = std({ color: '#6a513a', roughness: 0.95 });
    partial.soil = std({ color: '#5a4330', roughness: 1 });
    partial.strap = std({ color: '#1d2a33', roughness: 0.4 });
    // pallets, bearers and spacers: weathered offcuts sharing one texture set
    const rough = woodSideTexture('fir', 256, 77, !low);
    partial.palletWood = withPieceUv(std({ roughness: 0.9, ...maps(rough), color: '#cdbb98' }), 'box');
    partial.sticker = withPieceUv(std({ roughness: 0.95, ...maps(rough), color: '#93806a' }), 'box');
  });
  steps.set('livery', () => {
    partial.truckDoor = std({ map: lettering('truckDoor'), roughness: 0.5, metalness: 0.2 });
    partial.truckFront = std({ map: lettering('truckFront'), roughness: 0.5, metalness: 0.2 });
  });
  steps.set('sacks', () => {
    // woven polypropylene: threads in relief, the printed label flatter and glossier
    const woven = (name: 'sack5' | 'sack15') => {
      const map = lettering(name);
      return std({ roughness: 0.85, ...maps(physical(map, 2.6, (lum, warmth) => [lum, warmth < 0 ? 0.55 : 0.84, 0])), map });
    };
    partial.sack5 = woven('sack5');
    partial.sack15 = woven('sack15');
    partial.shaft = volumetricShaft(
      new THREE.MeshBasicMaterial({
        map: shaftTexture(),
        transparent: true,
        opacity: low ? 0 : 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  });

  return set;
}

/** Runs the remaining steps, yielding between them so the loading screen shows honest progress. */
export async function prepareDepotAssets(quality: QualityLevel, onProgress: (p: number) => void): Promise<DepotMaterials> {
  try {
    await Promise.race([Promise.all(FONTS.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    /* fonts are optional for canvas text */
  }
  const set = materialSet(quality);
  const total = set.steps.size;
  for (const key of [...set.steps.keys()]) {
    run(set, key);
    onProgress(1 - set.steps.size / total);
    await nextFrame();
  }
  if (set.letteringStale && fontsReady()) {
    for (const name of Object.keys(LETTERING) as Lettered[]) {
      set.mats[name].map?.dispose();
      set.mats[name].map = LETTERING[name]();
    }
    set.letteringStale = false;
  }
  onProgress(1);
  return set.mats;
}

/** Materials for this quality when they are already complete, lettering included. */
export function getCachedMaterials(quality: QualityLevel): DepotMaterials | null {
  const set = sets.get(tierOf(quality));
  return set && isComplete(set) && !set.letteringStale ? set.mats : null;
}

/** What one product needs, ready at once: its own wood or sacks, not the whole depot. */
export function getProductMaterials(product: Pick<Product, 'shape' | 'woodTone'>, quality: QualityLevel, pile = false): DepotMaterials {
  const set = materialSet(quality);
  const { shape, woodTone: tone } = product;
  const keys: string[] = [];
  if (shape === 'bag') keys.push('sacks', 'plain');
  else if (shape === 'bulk') keys.push('plain');
  else {
    const wood = tone === 'charcoal' ? 'eucalyptus' : tone;
    keys.push(`side:${wood}`, `round:${wood}`);
    if (tone === 'charcoal') keys.push('burnt');
    if (pile) keys.push('plain');
  }
  for (const key of keys) run(set, key);
  return set.mats;
}

/** Everything at once: blocks for most of a second, so only for tests and tools. */
export function getMaterialsSync(quality: QualityLevel): DepotMaterials {
  const set = materialSet(quality);
  for (const key of [...set.steps.keys()]) run(set, key);
  return set.mats;
}
