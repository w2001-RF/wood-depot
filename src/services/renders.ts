import type { Product } from '../types';

/**
 * Studio pictures of the 3D piles, rendered ahead of time by
 * `npm run renders` (scripts/render-products.mjs) so the catalogue shows the
 * real models without downloading the 3D engine.
 *
 * They are named after what the picture shows, not after the product: change a
 * product's section or wood in the admin and it stops matching, rather than
 * showing the wrong timber. ProductIllustration then falls back to its drawing.
 */
export function renderKey(p: Pick<Product, 'shape' | 'woodTone' | 'dimensions'>): string {
  const d = p.dimensions;
  const size = p.shape === 'board' ? [d.lengthM, d.widthCm, d.thicknessCm] : p.shape === 'round' ? [d.lengthM, d.diameterCm] : p.shape === 'bag' ? [d.weightKg] : [];
  return [p.shape, p.woodTone, ...size.map((v) => String(v ?? 0).replace('.', '_'))].join('-');
}

const files = import.meta.glob<string>('../assets/renders/*.webp', { eager: true, query: '?url', import: 'default' });

const views = import.meta.glob<string>('../assets/gallery/*.webp', { eager: true, query: '?url', import: 'default' });

/** The single-file build only carries the small pictures (vite.config.ts). */
const pair = ([small, large]: (string | undefined)[]) => (small ? { small, large: large ?? small } : null);

/** View of the 3D depot standing in for a gallery photo the business has not supplied yet. */
export function galleryView(id: string): { small: string; large: string } | null {
  return pair(GALLERY_WIDTHS.map((w) => views[`../assets/gallery/${id}-${w}.webp`]));
}

export const GALLERY_WIDTHS = [640, 1600] as const;
export const RENDER_WIDTHS = [480, 1200] as const;

/** Small and large picture of this product, or null when none was rendered. */
export function rendersOf(p: Product): { small: string; large: string } | null {
  return pair(RENDER_WIDTHS.map((w) => files[`../assets/renders/${renderKey(p)}-${w}.webp`]));
}
