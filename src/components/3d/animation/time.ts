/** [real time, scene time] — real times must increase. */
export type TimeKey = readonly [number, number];

/**
 * Time remapping: reads scene time off a curve instead of the clock, so one
 * motion can hold, slow down or rush without touching its keyframes.
 * Monotone cubic (Fritsch–Carlson): eases through the keys, never overshoots,
 * and a flat pair of keys is a true pause.
 */
export function remapTime(t: number, keys: readonly TimeKey[]): number {
  const last = keys.length - 1;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[last][0]) return keys[last][1];
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const slope = (k: number) => (k < 0 || k >= last ? 0 : (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]));
  const tangent = (k: number) => {
    const a = slope(k - 1);
    const b = slope(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = keys[i + 1][0] - keys[i][0];
  const s = (t - keys[i][0]) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * keys[i][1] + (s3 - 2 * s2 + s) * h * tangent(i) + (3 * s2 - 2 * s3) * keys[i + 1][1] + (s3 - s2) * h * tangent(i + 1);
}
