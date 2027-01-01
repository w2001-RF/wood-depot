import type { WoodTone } from '../types';

/** Wood colours shared by the 3D textures and the drawn illustrations (kept apart from three.js). */
export const TONES: Record<WoodTone, { base: string; dark: string; light: string; ring: string }> = {
  pine: { base: '#c99d66', dark: '#8d6036', light: '#e0b985', ring: '#a6763f' },
  fir: { base: '#cdb48a', dark: '#93784f', light: '#e3d0a8', ring: '#b0915f' },
  eucalyptus: { base: '#ad7a52', dark: '#6c4126', light: '#c79466', ring: '#8a5733' },
  charcoal: { base: '#2a2522', dark: '#141110', light: '#3d3632', ring: '#1d1916' },
};
