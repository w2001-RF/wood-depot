import { describe, expect, it } from 'vitest';
import { galleryItems } from '../src/data/gallery';
import { products } from '../src/data/products';
import { galleryView, renderKey, rendersOf } from '../src/services/renders';

describe('pre-rendered pictures', () => {
  // failing here means: run `npm run renders`
  it('covers every demo product', () => {
    for (const p of products) expect(rendersOf(p), p.id).not.toBeNull();
  });

  it('covers every gallery item without a real photo', () => {
    for (const g of galleryItems) if (!g.src) expect(galleryView(g.id), g.id).not.toBeNull();
  });

  it('drops the picture instead of showing another section or wood', () => {
    const board = products.find((p) => p.shape === 'board')!;
    const resized = { ...board, dimensions: { ...board.dimensions, widthCm: 99 } };
    expect(renderKey(resized)).not.toBe(renderKey(board));
    expect(rendersOf(resized)).toBeNull();
    expect(rendersOf({ ...board, name: { fr: 'Autre nom', ar: 'اسم آخر' } })).not.toBeNull();
  });

  it('names fractional sizes without a dot', () => {
    expect(renderKey({ shape: 'board', woodTone: 'pine', dimensions: { lengthM: 1.5, widthCm: 6, thicknessCm: 2.5 } })).toBe('board-pine-1_5-6-2_5');
  });
});
