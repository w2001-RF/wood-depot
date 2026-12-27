import * as THREE from 'three';
import type { QualityLevel, WoodTone } from '../../../types';
import {
  blockWallTexture,
  concreteTexture,
  corrugatedTexture,
  endGrainTexture,
  groundTexture,
  poleTexture,
  sackTexture,
  shaftTexture,
  truckDoorTexture,
  truckFrontTexture,
  woodSideTexture,
} from './textures';

/** Shared materials. Generated once per session; every stack reuses them (no per-mesh shader cost). */
export interface DepotMaterials {
  woodSide: Record<WoodTone, THREE.MeshStandardMaterial[]>;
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
  rubber: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  skylight: THREE.MeshStandardMaterial;
  film: THREE.MeshStandardMaterial;
  sack5: THREE.MeshStandardMaterial;
  sack15: THREE.MeshStandardMaterial;
  charcoal: THREE.MeshStandardMaterial;
  plant: THREE.MeshStandardMaterial;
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
  steps: (() => void)[];
  /** index of the next step to run; the set is complete once it reaches steps.length */
  next: number;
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

const isComplete = (set: MaterialSet) => set.next >= set.steps.length;

/**
 * The single recipe for the shared materials. The depot runs it step by step
 * behind its loading screen; the landing scene and the product viewer run it in one go.
 */
function createSet(tier: Tier): MaterialSet {
  const low = tier === 'low';
  const S = low ? 256 : 512;
  // the colour map doubles as a relief map, except on the light tier
  const relief = (map: THREE.Texture) => (low ? null : map);
  const tones: WoodTone[] = ['pine', 'fir', 'eucalyptus', 'charcoal'];
  const steps: (() => void)[] = [];
  // filled step by step below; complete once every step has run
  const partial = { woodSide: {}, woodEnd: {}, pole: {} } as unknown as DepotMaterials;
  const set: MaterialSet = { mats: partial, steps, next: 0, letteringStale: false };
  const lettering = (name: Lettered) => {
    if (!fontsReady()) set.letteringStale = true;
    return LETTERING[name]();
  };

  tones.forEach((tone, ti) => {
    steps.push(() => {
      // two face variants per tone so neighbouring boards don't repeat
      partial.woodSide[tone] = [0, 1].map((v) => {
        const map = woodSideTexture(tone, S, 100 + ti * 10 + v);
        // the grain doubles as a relief map: saw marks and growth lines catch the light
        return std({ map, bumpMap: relief(map), bumpScale: 0.7, roughness: tone === 'charcoal' ? 0.95 : 0.82, metalness: 0 });
      });
    });
    steps.push(() => {
      partial.woodEnd[tone] = std({ map: endGrainTexture(tone, S / 2, 200 + ti), roughness: 0.9 });
      const pm = poleTexture(tone, S, 300 + ti);
      partial.pole[tone] = std({ map: pm, bumpMap: relief(pm), bumpScale: 1.2, roughness: 0.85 });
    });
  });

  steps.push(() => {
    const t = concreteTexture(S);
    t.repeat.set(1, 1);
    partial.concrete = std({ map: t, bumpMap: relief(t), bumpScale: 0.6, roughness: 0.78, metalness: 0.02 });
    const p = std({ color: '#efe6d4', roughness: 0.7 });
    partial.paintLine = p;
  });
  steps.push(() => {
    const g = groundTexture(S);
    partial.ground = std({ map: g, bumpMap: relief(g), bumpScale: 1.2, roughness: 1 });
    const g2 = groundTexture(S, 23);
    partial.courtyard = std({ map: g2, roughness: 1, color: '#d9c9ae' });
  });
  steps.push(() => {
    const roof = corrugatedTexture(256, '#a9aaa4', 12);
    partial.roof = std({ map: roof, bumpMap: roof, bumpScale: 2, roughness: 0.55, metalness: 0.55, side: THREE.DoubleSide });
    const wall = corrugatedTexture(256, '#d8cdb8', 14);
    partial.wallMetal = std({ map: wall, bumpMap: wall, bumpScale: 1.5, roughness: 0.6, metalness: 0.25, side: THREE.DoubleSide });
    const bw = blockWallTexture(256);
    partial.wallBlock = std({ map: bw, bumpMap: relief(bw), bumpScale: 1.4, roughness: 0.92 });
  });
  steps.push(() => {
    partial.steel = std({ color: '#2f3632', roughness: 0.55, metalness: 0.6 });
    partial.paintGreen = std({ color: '#1f3a2e', roughness: 0.5, metalness: 0.2 });
    partial.paintOchre = std({ color: '#c99a2e', roughness: 0.45, metalness: 0.15 });
    partial.paintWhite = std({ color: '#ece6da', roughness: 0.45, metalness: 0.1 });
    partial.rubber = std({ color: '#1a1a1a', roughness: 0.9 });
    partial.glass = std({ color: '#2a3b40', roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.75 });
    partial.skylight = std({ color: '#fff6e3', emissive: '#fff1d6', emissiveIntensity: 0.9, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    partial.film = std({ color: '#f3f6f1', roughness: 0.25, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    partial.charcoal = std({ color: '#1d1a18', roughness: 0.75, metalness: 0.25 });
    partial.plant = std({ color: '#4f7a3a', roughness: 0.8 });
    partial.soil = std({ color: '#5a4330', roughness: 1 });
    partial.sticker = std({ color: '#8a6a45', roughness: 0.95 });
    partial.strap = std({ color: '#1d2a33', roughness: 0.4, metalness: 0.1 });
    partial.truckDoor = std({ map: lettering('truckDoor'), roughness: 0.5, metalness: 0.2 });
    partial.truckFront = std({ map: lettering('truckFront'), roughness: 0.5, metalness: 0.2 });
    partial.palletWood = std({ map: woodSideTexture('fir', 256, 77), color: '#d8c7a5', roughness: 0.9 });
  });
  steps.push(() => {
    partial.sack5 = std({ map: lettering('sack5'), roughness: 0.85 });
    partial.sack15 = std({ map: lettering('sack15'), roughness: 0.85 });
    partial.shaft = new THREE.MeshBasicMaterial({
      map: shaftTexture(),
      transparent: true,
      opacity: low ? 0 : 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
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
  while (!isComplete(set)) {
    set.steps[set.next++]();
    onProgress(set.next / set.steps.length);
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

/** Synchronous variant for the landing scene and the product viewer. */
export function getMaterialsSync(quality: QualityLevel): DepotMaterials {
  const set = materialSet(quality);
  while (!isComplete(set)) set.steps[set.next++]();
  return set.mats;
}
