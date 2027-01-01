// Original soundtrack, synthesised here: no licence to buy, nothing to credit.
// node scripts/marketing-video/music.mjs <out.wav> <long|short> [clicks as JSON]
import { writeFileSync } from 'node:fs';
import { TIMELINES } from './timeline.mjs';

const SR = 44100;
const [out, version = 'long', taps = '[]'] = process.argv.slice(2);
const { seconds, drop, calm, hits, whooshes } = TIMELINES[version];
const N = Math.ceil((seconds + 0.02) * SR);
const dry = [new Float32Array(N), new Float32Array(N)];
const wet = [new Float32Array(N), new Float32Array(N)];
const BEAT = 0.5; // 120 to the minute
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

/** Adds a sound: f(t) for `len` seconds from `at`. */
function add(at, len, gain, pan, send, f) {
  const from = Math.round(at * SR);
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = Math.max(0, -from); i < len * SR && from + i < N; i++) {
    const v = f(i / SR);
    dry[0][from + i] += v * l;
    dry[1][from + i] += v * r;
    wet[0][from + i] += v * l * send;
    wet[1][from + i] += v * r * send;
  }
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const sin = (f, t) => Math.sin(2 * Math.PI * f * t);

const kick = (at, g = 0.85) => add(at, 0.32, g, 0, 0, (t) => Math.sin(2 * Math.PI * (48 * t + 9 * (1 - Math.exp(-t * 38)))) * Math.exp(-t * 11) + noise() * 0.25 * Math.exp(-t * 300));
const clap = (at, g = 0.3) => {
  let low = 0;
  add(at, 0.22, g, 0.05, 0.35, (t) => {
    const n = noise();
    low += (n - low) * 0.25;
    return (n - low) * (Math.exp(-t * 26) + (t < 0.03 ? Math.exp(-((t * 100) % 1) * 5) : 0) * 0.7);
  });
};
const shaker = (at, g, pan) => {
  let last = 0;
  add(at, 0.07, g, pan, 0.05, (t) => {
    const n = noise();
    const v = n - last;
    last = n;
    return v * Math.min(1, t * 200) * Math.exp(-t * 60);
  });
};
// two pieces of wood knocked together
const knock = (at, f, g, pan) => add(at, 0.14, g, pan, 0.3, (t) => (sin(f, t) + 0.5 * sin(f * 2.72, t) * Math.exp(-t * 40)) * Math.exp(-t * 42));
// wooden bars: fundamental, and the fourth harmonic that makes a marimba
const marimba = (at, m, g, pan) => add(at, 1.1, g, pan, 0.4, (t) => (sin(hz(m), t) * Math.exp(-t * 5) + 0.35 * sin(hz(m) * 4, t) * Math.exp(-t * 16) + 0.12 * sin(hz(m) * 9.2, t) * Math.exp(-t * 45)) * Math.min(1, t * 900));
const bass = (at, m, len, g = 0.42) => add(at, len, g, 0, 0, (t) => Math.tanh(1.7 * (sin(hz(m), t) + 0.35 * sin(hz(m) * 2, t))) * Math.min(1, t * 200) * Math.min(1, (len - t) * 40));
const pad = (at, notes, len, g) =>
  notes.forEach((m, k) => {
    for (const d of [-1, 1]) {
      let y = 0;
      const f = hz(m) * (1 + d * 0.0028);
      add(at, len + 0.5, g, d * 0.7, 0.5, (t) => {
        const saw = 2 * ((t * f + k * 0.37) % 1) - 1;
        y += (saw - y) * (0.045 + 0.03 * Math.sin(t * 0.9 + k));
        return y * Math.min(1, t / 0.35) * Math.min(1, Math.max(0, (len + 0.5 - t) / 0.5));
      });
    }
  });
const whoosh = (at, len = 0.7, g = 0.34) => {
  let a = 0;
  let b = 0;
  add(at - len * 0.55, len, g, 0, 0.3, (t) => {
    const k = t / len;
    const cut = 0.02 + 0.4 * Math.sin(k * Math.PI) ** 2;
    a += (noise() - a) * cut;
    b += (a - b) * cut;
    return (a - b * 0.6) * Math.sin(k * Math.PI) ** 2 * 2;
  });
};
const impact = (at, g = 0.9) => {
  add(at, 1.6, g, 0, 0.25, (t) => Math.sin(2 * Math.PI * (34 * t + 5 * (1 - Math.exp(-t * 14)))) * Math.exp(-t * 3.2));
  let y = 0;
  add(at, 1.4, g * 0.4, 0, 0.7, (t) => ((y += (noise() - y) * 0.16), y * Math.exp(-t * 4.5)));
};
const tap = (at) => add(at, 0.05, 0.3, 0.1, 0.1, (t) => (sin(1900, t) + noise() * 0.4) * Math.exp(-t * 130));

// Am – F – C – G, one bar each
const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 60, 64, 67], [55, 59, 62, 67]];
const ROOTS = [33, 29, 36, 31];
const RIFF = [0, 2, 3, 1, 2, 3, 0, 2, 3, 1, 2, 0, 3, 2, 1, 2];
const end = seconds - 2; // the last bar only rings
for (let bar = 0; bar * 2 < seconds; bar++) {
  const at = bar * 2;
  const c = bar * 2 >= end ? 0 : bar % 4;
  const full = at >= drop && at < end && !(at >= calm[0] && at < calm[1]);
  const last = at >= end;
  pad(at, CHORDS[c], Math.min(2, seconds - at), last ? 0.05 : full ? 0.045 : 0.06);
  if (last) {
    impact(at, 0.7);
    [57, 64, 69, 72].forEach((m, i) => marimba(at + i * 0.07, m + 12, 0.22, (i - 1.5) * 0.3));
    bass(at, 33, 1.6, 0.35);
    continue;
  }
  for (let i = 0; i < 16; i++) {
    const t = at + i * (BEAT / 4);
    const swing = i % 2 ? 0.012 : 0;
    if (at >= drop - 2 && at < drop) {
      if (i % 4 === 0) knock(t, 620, 0.16 + i * 0.008, 0); // the bar before the drop holds its breath
      continue;
    }
    if (i % 2 === 0 || full) marimba(t + swing, CHORDS[c][RIFF[i]] + (i % 8 > 5 ? 24 : 12), (full ? 0.15 : 0.13) * (i % 4 ? 0.75 : 1), Math.sin(i * 1.7) * 0.5);
    if (full) {
      if (i % 4 === 0) kick(t);
      if (i % 8 === 4) clap(t);
      shaker(t + swing, i % 4 === 2 ? 0.13 : 0.06, 0.35);
      if ([3, 6, 11, 14].includes(i)) knock(t + swing, i % 2 ? 840 : 620, 0.17, -0.45);
      if ([0, 3, 6, 10, 12].includes(i)) bass(t, ROOTS[c] + (i === 10 ? 12 : 0), 0.2);
    } else if (i % 8 === 0) knock(t, 620, 0.13, -0.3);
  }
}
hits.forEach((t) => impact(t));
whooshes.forEach((t) => whoosh(t));
JSON.parse(taps).forEach(tap);

// room: four combs and two all-passes a side
for (const side of [0, 1]) {
  const sum = new Float32Array(N);
  for (const d of [1557, 1617, 1491, 1422]) {
    const buf = new Float32Array(d + side * 23);
    let low = 0;
    for (let i = 0; i < N; i++) {
      const j = i % buf.length;
      const y = buf[j];
      low += (y - low) * 0.55;
      buf[j] = wet[side][i] + low * 0.8;
      sum[i] += y * 0.22;
    }
  }
  for (const d of [225, 556]) {
    const buf = new Float32Array(d + side * 23);
    for (let i = 0; i < N; i++) {
      const j = i % buf.length;
      const y = buf[j] - sum[i] * 0.5;
      buf[j] = sum[i] + buf[j] * 0.5;
      sum[i] = y;
    }
  }
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const fade = Math.min(1, t * 20) * Math.min(1, Math.max(0, (seconds - t) / 0.9));
    dry[side][i] = Math.tanh((dry[side][i] + sum[i]) * 0.85) * fade;
  }
}
const pcm = Buffer.alloc(44 + N * 4);
pcm.write('RIFF', 0);
pcm.writeUInt32LE(36 + N * 4, 4);
pcm.write('WAVEfmt ', 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(SR, 24);
pcm.writeUInt32LE(SR * 4, 28);
pcm.writeUInt16LE(4, 32);
pcm.writeUInt16LE(16, 34);
pcm.write('data', 36);
pcm.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) for (const s of [0, 1]) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, dry[s][i])) * 32000), 44 + i * 4 + s * 2);
writeFileSync(out, pcm);
