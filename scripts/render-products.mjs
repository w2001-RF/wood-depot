// Renders the catalogue and gallery pictures from the 3D models into src/assets.
// Run `npm run renders` after changing a material, a pile, the depot or the demo products.
// Uses the installed Edge or Chrome through Playwright; nothing is downloaded.
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

/** Gallery views taken in the depot itself: camera, then the point it looks at. */
const VIEWS = {
  g1: [[-3.4, 1.75, -1.2], [-9.6, 1.35, -11.5]],
  g2: [[4.7, 1.55, -4.6], [9.4, 0.65, -9.6]],
  g4: [[-7.0, 1.75, -20.4], [-11.6, 1.05, -26.5]],
  g5: [[6.3, 2.1, -16.4], [11.4, 1.35, -23]],
  g6: [[6.9, 2.7, -45.9], [0.9, 1.5, -51.6]],
  g7: [[-1.5, 1.45, -17.4], [-4.6, 0.55, -21.2]],
  g8: [[-5.0, 1.9, -35.9], [-10.3, 0.45, -38.9]],
  g9: [[4.9, 1.9, -59.4], [0.1, 1.35, -54.6]],
};

const server = await createServer({ server: { port: 5390, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const home = server.resolvedUrls.local[0];
const launch = (channel) => chromium.launch({ channel, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const browser = await launch('msedge').catch(() => launch('chrome'));

/** Writes { name: { width: dataUrl } } and removes pictures no longer produced. */
async function save(folder, pictures) {
  const out = new URL(`../src/assets/${folder}/`, import.meta.url);
  await mkdir(out, { recursive: true });
  const written = new Set();
  let bytes = 0;
  for (const [name, sizes] of Object.entries(pictures))
    for (const [w, url] of Object.entries(sizes)) {
      const data = Buffer.from(url.split(',')[1], 'base64');
      await writeFile(new URL(`${name}-${w}.webp`, out), data);
      written.add(`${name}-${w}.webp`);
      bytes += data.length;
    }
  for (const f of await readdir(out)) if (f.endsWith('.webp') && !written.has(f)) await rm(new URL(f, out));
  console.log(`${folder}: ${written.size} pictures, ${Math.round(bytes / 1024)} kB`);
}

async function products() {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`${home}scripts/product-studio/index.html`);
  await page.waitForFunction(() => window.studio, null, { timeout: 20_000 });
  const pictures = {};
  for (const key of await page.evaluate(() => window.studio.keys)) pictures[key] = await page.evaluate((k) => window.studio.shoot(k), key);
  await save('renders', pictures);
  return page.evaluate(() => window.studio.formwork());
}

async function depot() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`${home}depot?debug&quality=high`);
  await page.waitForFunction(() => window.__wd?.gl && ['explore', 'cinematic'].includes(window.__wd.depot.getState().phase), null, { timeout: 20_000 });
  await page.addStyleTag({ content: 'body * { visibility: hidden } canvas[data-engine] { visibility: visible }' });
  await page.evaluate(() => {
    const w = window.__wd;
    w.depot.getState().setPhase('explore');
    const draw = w.gl.render.bind(w.gl);
    // the last camera position before drawing wins over the walking controller
    w.gl.render = (scene, camera) => {
      if (scene === w.scene && w.shot) {
        camera.position.set(...w.shot[0]);
        camera.fov = 50;
        camera.updateProjectionMatrix();
        camera.lookAt(...w.shot[1]);
        camera.updateMatrixWorld(true);
      }
      draw(scene, camera);
    };
  });
  const pictures = {};
  for (const [id, shot] of Object.entries(VIEWS)) {
    await page.evaluate((s) => (window.__wd.shot = s), shot);
    await page.waitForTimeout(700);
    const png = (await page.screenshot()).toString('base64');
    pictures[id] = await page.evaluate(async (data) => {
      const { GALLERY_WIDTHS } = await import('/src/services/renders.ts');
      const { webpSizes } = await import('/scripts/product-studio/webp.ts');
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      return webpSizes(img, GALLERY_WIDTHS, 0.76);
    }, png);
  }
  return pictures;
}

try {
  const [g3, views] = await Promise.all([products(), depot()]);
  await save('gallery', { ...views, g3 });
} finally {
  await browser.close();
  await server.close();
}
