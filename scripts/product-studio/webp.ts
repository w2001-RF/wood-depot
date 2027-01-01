/** WebP copies of a canvas. Halved step by step, which averages fine grain instead of skipping over it. */
export function webpSizes(source: HTMLCanvasElement | HTMLImageElement, widths: readonly number[], quality: number): Record<number, string> {
  const ratio = source.height / source.width;
  const scaled = (from: HTMLCanvasElement | HTMLImageElement, width: number) => {
    const c = Object.assign(document.createElement('canvas'), { width, height: Math.round(width * ratio) });
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, 0, 0, c.width, c.height);
    return c;
  };
  return Object.fromEntries(
    widths.map((w) => {
      let c = source;
      while (c.width >= w * 2) c = scaled(c, c.width / 2);
      return [w, scaled(c, w).toDataURL('image/webp', quality)];
    }),
  );
}
