// Films the built site frame by frame. Inside the page, time only moves when a
// frame has been taken, so the result is smooth whatever the computer does.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

export const FPS = 30;
const PORT = 5395;
const SUB = 2; // the site runs at 60 images/s, one in two is kept

/** Runs in the page before the site: a clock that can be stopped and stepped. */
function clock() {
  const real = { now: performance.now.bind(performance), raf: window.requestAnimationFrame.bind(window), set: window.setTimeout.bind(window), clear: window.clearTimeout.bind(window) };
  let frozen = false;
  let shift = 0;
  let at = 0;
  let id = 1e6;
  let frames = [];
  const timers = new Map();
  const epoch = Date.now() - real.now();
  const now = () => (frozen ? at : real.now() + shift);
  performance.now = now;
  Date.now = () => Math.round(epoch + now());
  window.requestAnimationFrame = (cb) => {
    const n = ++id;
    if (frozen) frames.push([n, cb]);
    else real.raf(() => (frozen ? frames.push([n, cb]) : cancelled.delete(n) || cb(now())));
    return n;
  };
  const cancelled = new Set();
  window.cancelAnimationFrame = (n) => {
    cancelled.add(n);
    frames = frames.filter((f) => f[0] !== n);
  };
  window.setTimeout = (cb, ms = 0, ...a) => {
    if (typeof cb !== 'function') return real.set(cb, ms);
    const n = ++id;
    const due = now() + (ms || 0);
    timers.set(n, { due, cb: () => cb(...a) });
    if (!frozen) real.set(() => !frozen && fire(n), ms);
    return n;
  };
  window.clearTimeout = (n) => (timers.delete(n) ? undefined : real.clear(n));
  const fire = (n) => {
    const t = timers.get(n);
    timers.delete(n);
    t?.cb();
  };
  window.__clock = {
    freeze() {
      at = now();
      frozen = true;
    },
    async step(ms, times) {
      for (let i = 0; i < times; i++) {
        at += ms;
        for (const [n, t] of [...timers]) if (t.due <= at) fire(n);
        const run = frames;
        frames = [];
        for (const [, cb] of run) cb(at);
        for (const a of document.getAnimations()) {
          const end = a.effect?.getComputedTiming().endTime ?? 0;
          if (a.playState === 'finished') continue;
          const t = Number(a.currentTime ?? 0);
          if (a.playState === 'running') a.pause();
          if (t + ms >= end) a.finish();
          else a.currentTime = (a.__seen ? t : 0) + ms;
          a.__seen = true;
        }
        await new Promise((r) => real.set(r, 0));
      }
      // until the browser has really put this image on screen
      await new Promise((r) => real.raf(() => real.raf(r)));
    },
  };
}

/** Visible pointer, and a free camera for the 3D depot. */
function crew() {
  const css = `#film-pointer{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:30px;height:36px;filter:drop-shadow(0 3px 5px rgba(0,0,0,.45))}
  #film-tap{position:fixed;z-index:2147483646;pointer-events:none;width:64px;height:64px;margin:-32px;border-radius:50%;border:4px solid #c99a2e;background:rgba(201,154,46,.25)}
  html{scrollbar-width:none!important;scroll-behavior:auto!important}::-webkit-scrollbar{display:none}`;
  window.__film = {
    pointer(x, y, tap, touch) {
      if (!document.getElementById('film-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'film-css', textContent: css }));
      let p = document.getElementById('film-pointer');
      if (!p) {
        p = Object.assign(document.createElement('div'), { id: 'film-pointer', innerHTML: '<svg viewBox="0 0 24 29" width="30" height="36"><path d="M2 1v22l6-5.4 3.8 9 4.2-1.8-3.8-8.8H21z" fill="#fff" stroke="#1c130d" stroke-width="1.8" stroke-linejoin="round"/></svg>' });
        document.body.append(p, Object.assign(document.createElement('div'), { id: 'film-tap' }));
      }
      p.style.display = touch ? 'none' : '';
      p.style.transform = `translate(${x}px,${y}px) scale(${tap > 0 && tap < 0.4 ? 0.86 : 1})`;
      const t = document.getElementById('film-tap');
      t.style.left = `${x}px`;
      t.style.top = `${y}px`;
      t.style.opacity = tap > 0 && tap < 1 ? String(1 - tap) : '0';
      t.style.transform = `scale(${0.3 + tap * 1.1})`;
    },
    css(id, text) {
      let s = document.getElementById(id);
      if (!s) document.head.append((s = Object.assign(document.createElement('style'), { id })));
      s.textContent = text;
    },
    /** the last camera given before drawing wins over the walking controller */
    takeCamera() {
      const w = window.__wd;
      if (w.taken) return;
      w.taken = true;
      const draw = w.gl.render.bind(w.gl);
      w.gl.render = (scene, camera) => {
        if (scene === w.scene && w.shot) {
          const [p, l, fov] = w.shot;
          camera.position.set(...p);
          camera.fov = fov;
          camera.updateProjectionMatrix();
          camera.lookAt(...l);
          camera.updateMatrixWorld(true);
        }
        draw(scene, camera);
      };
    },
  };
}

export const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
export const soft = (k) => k * k * (3 - 2 * k);
export const mix = (a, b, k) => a + (b - a) * k;
export const mix3 = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

export async function studio({ draft, out }) {
  const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' });
  const launch = (channel) => chromium.launch({ channel, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] });
  const browser = await launch('msedge').catch(() => launch('chrome'));

  async function open(name, url, { width, height, scale = 1, mobile = false, lang = 'fr' }) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: mobile, isMobile: mobile, locale: 'fr-FR' });
    // only the site itself and its fonts: no quote, count or map request can leave while filming
    await context.route('**/*', (r) => (/^(http:\/\/localhost|https:\/\/fonts\.(googleapis|gstatic)\.com|data:|blob:)/.test(r.request().url()) ? r.continue() : r.abort()));
    await context.addInitScript(clock);
    await context.addInitScript(crew);
    await context.addInitScript((l) => localStorage.setItem('wd-lang', l), lang);
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(name, e.message));
    await page.goto(`http://localhost:${PORT}${url}`);
    await page.evaluate(() => document.fonts.ready);
    const cdp = await context.newCDPSession(page);
    const dir = `${out}/${name}`;
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    let n = 0;
    let pos = { x: width * 0.6, y: height * 0.7 };
    let tapAt = null;
    const taps = [];
    const shot = async () => {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93, optimizeForSpeed: true });
      await writeFile(`${dir}/${String(n).padStart(4, '0')}.jpg`, Buffer.from(data, 'base64'));
    };
    const s = {
      page,
      width,
      height,
      frozen: () => page.evaluate(() => window.__clock.freeze()),
      /** moves the clock without filming */
      skip: (seconds) => page.evaluate(([ms, t]) => window.__clock.step(ms, t), [1000 / 60, Math.round(seconds * 60)]),
      /** films `seconds`; `act(k, eased)` runs before each image, k from 0 to 1 */
      async film(seconds, act) {
        const total = Math.round(seconds * FPS);
        for (let i = 0; i < total; i++) {
          await act?.((i + 1) / total);
          if (cursor) {
            const tap = tapAt === null ? 0 : (n - tapAt + 1) / 14;
            await page.evaluate(([x, y, t, m]) => window.__film.pointer(x, y, t, m), [pos.x, pos.y, tap, mobile]);
          }
          await page.evaluate(([ms, t]) => window.__clock.step(ms, t), [1000 / FPS / SUB, SUB]);
          if (!draft || i === total - 1 || i === Math.floor(total / 2)) await shot();
          n++;
        }
      },
      /** glides to the middle of an element, then clicks it */
      async click(locator, seconds = 0.6, after = 0.25) {
        await s.point(locator, seconds);
        tapAt = n;
        taps.push(n / FPS);
        if (mobile) await locator.evaluate((e) => e.click());
        else await page.mouse.click(pos.x, pos.y);
        await s.film(after);
      },
      async point(locator, seconds = 0.6) {
        const b = await locator.boundingBox();
        const from = { ...pos };
        const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        await s.film(seconds, async (k) => {
          const e = ease(k);
          pos = { x: mix(from.x, to.x, e), y: mix(from.y, to.y, e) - Math.sin(e * Math.PI) * 18 };
          if (!mobile) await page.mouse.move(pos.x, pos.y);
        });
      },
      async type(locator, text, seconds) {
        await locator.evaluate((e) => e.focus());
        let typed = 0;
        await s.film(seconds, async (k) => {
          const upto = Math.ceil(k * text.length);
          if (upto > typed) await page.keyboard.insertText(text.slice(typed, upto));
          typed = upto;
        });
      },
      async scroll(to, seconds, selector) {
        const from = await page.evaluate((q) => (q ? document.querySelector(q).scrollTop : window.scrollY), selector);
        await s.film(seconds, (k) => page.evaluate(([y, q]) => (q ? (document.querySelector(q).scrollTop = y) : window.scrollTo(0, y)), [mix(from, to, ease(k)), selector]));
      },
      pointer(on) {
        cursor = on;
      },
      /** loads the lazy pictures before filming a scroll */
      async warm() {
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 500) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 60));
          }
          await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
          window.scrollTo(0, 0);
        });
      },
      async depot() {
        await page.waitForFunction(() => window.__wd?.gl && window.__wd.depot.getState().phase === 'explore', null, { timeout: 40_000 });
        await page.evaluate(() => window.__film.takeCamera());
        await page.waitForTimeout(600);
      },
      look: (shotAt) => page.evaluate((v) => (window.__wd.shot = v), shotAt),
      async done() {
        await writeFile(`${dir}/clip.json`, JSON.stringify({ images: n, taps }));
        await context.close();
        console.log(`${name}: ${n} images (${(n / FPS).toFixed(1)} s)`);
      },
    };
    let cursor = true;
    return s;
  }
  return { open, close: async () => (await browser.close(), server.close()) };
}
