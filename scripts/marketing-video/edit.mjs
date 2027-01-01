// Edits the filmed clips: node scripts/marketing-video/edit.mjs <folder> <long|short> <film.mp4> [--stills 1,2.5,…]
// Needs ffmpeg: in the PATH, or its address in FFMPEG.
import { execFileSync, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { loadEnv } from 'vite';
import { TIMELINES } from './timeline.mjs';

const args = process.argv.slice(2);
const stills = args.includes('--stills') ? args[args.indexOf('--stills') + 1].split(',').map(Number) : null;
const [folder, version, target] = args;
const T = TIMELINES[version];
const FPS = 30;
const here = new URL('.', import.meta.url);
const env = loadEnv('production', process.cwd(), 'VITE_');
const name = env.VITE_BUSINESS_NAME || 'Wood Depot';
const link = process.env.VIDEO_LINK || env.VITE_SITE_URL?.replace(/^https?:\/\/|\/$/g, '') || '';

const clips = Object.fromEntries(readdirSync(folder).filter((d) => existsSync(`${folder}/${d}/clip.json`)).map((d) => [d, JSON.parse(readFileSync(`${folder}/${d}/clip.json`))]));
for (const s of T.shots)
  for (const c of [s.clip, ...(s.clips ?? [])].filter(Boolean)) {
    if (!clips[c]) throw new Error(`clip ${c} has not been filmed`);
    const need = (s.from ?? 0) + s.len * (s.speed ?? 1);
    if (s.clip && s.kind !== 'end' && need > clips[c].images / FPS + 0.1) console.warn(`${c}: ${need.toFixed(1)} s used, ${(clips[c].images / FPS).toFixed(1)} s filmed, the last image is held`);
  }

const TYPES = { html: 'text/html', mjs: 'text/javascript', jpg: 'image/jpeg', json: 'application/json' };
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/clips.json') return res.setHeader('content-type', TYPES.json).end(JSON.stringify(clips));
  const clip = /^\/raw\/([\w-]+\/\d+\.jpg)$/.exec(path);
  const file = clip ? `${folder}/${clip[1]}` : ['/edit.html', '/timeline.mjs'].includes(path) ? new URL(`.${path}`, here) : null;
  if (!file || !existsSync(file)) return res.writeHead(404).end();
  res.setHeader('content-type', TYPES[path.split('.').pop()]);
  createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/edit.html?${new URLSearchParams({ version, name, link })}`;

const launch = (channel) => chromium.launch({ channel, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const browser = await launch('msedge').catch(() => launch('chrome'));
const images = `${target}.images`;
rmSync(images, { recursive: true, force: true });
mkdirSync(images, { recursive: true });
const times = stills ?? Array.from({ length: T.seconds * FPS }, (_, i) => i / FPS);
let next = 0;
await Promise.all(
  Array.from({ length: stills ? 2 : 6 }, async () => {
    const page = await browser.newPage({ viewport: { width: T.width, height: T.height } });
    page.on('pageerror', (e) => console.error(e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.ready, null, { timeout: 15_000 });
    const cdp = await page.context().newCDPSession(page);
    while (next < times.length) {
      const i = next++;
      await page.evaluate((t) => window.draw(t), times[i]);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true });
      writeFileSync(`${images}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(data, 'base64'));
    }
  }),
);
await browser.close();
server.close();
if (!stills) {
  // a click is heard where the pointer taps on screen
  const taps = T.shots.flatMap((s) => (s.clip && s.kind !== 'end' ? clips[s.clip].taps.map((t) => s.at + (t - (s.from ?? 0)) / (s.speed ?? 1)).filter((t) => t > s.at && t < s.at + s.len) : []));
  execFileSync(process.execPath, [new URL('music.mjs', here).pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' '), `${target}.wav`, version, JSON.stringify(taps)], { stdio: 'inherit' });
  const r = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', `${images}/%05d.jpg`, '-i', `${target}.wav`, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-movflags', '+faststart', '-shortest', target], { stdio: 'inherit' });
  if (r.status) throw new Error(`ffmpeg failed (${r.error?.message ?? r.status})`);
  rmSync(images, { recursive: true });
  rmSync(`${target}.wav`);
  console.log(target);
}
