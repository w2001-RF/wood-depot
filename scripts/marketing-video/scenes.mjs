// What is filmed. Each scene is a clip of raw images, edited together by edit.html.
import { ease, mix, mix3, soft } from './camera.mjs';

const WIDE = { width: 1920, height: 1080 };
const TALL = { width: 1080, height: 1920 };
const WINDOW = { width: 1440, height: 900, scale: 1.25 };
const PHONE = { width: 390, height: 844, scale: 2.25, mobile: true };
const ONLY_3D = 'body *{visibility:hidden}canvas[data-engine]{visibility:visible}';

/** Camera moves through the depot: [position, target] from → to, seconds, lens. */
const MOVES = {
  racks: { from: [[-1.9, 1.75, -1.6], [5.4, 1.1, -9.4]], to: [[-0.5, 1.5, -3.6], [6, 1.15, -10.6]], s: 2.2, fov: 50 },
  orchard: { from: [[-1.4, 1.2, -16.9], [-6.5, 0.9, -23]], to: [[-5.3, 1.45, -20.2], [-12.5, 1.2, -26.5]], s: 2.2, fov: 52 },
  greenhouse: { from: [[5.4, 2.5, -15.4], [11.3, 1.2, -22.5]], to: [[7.6, 1.55, -17.3], [11.3, 1.1, -24]], s: 2.2, fov: 52 },
  charcoal: { from: [[-3.8, 1.5, -34.2], [-9.5, 0.8, -38.5]], to: [[-6.6, 1.15, -36.9], [-11.3, 0.6, -39.6]], s: 2.2, fov: 48 },
  truck: { from: [[8.6, 1.5, -59.2], [0.6, 1.6, -53]], to: [[9.8, 3.1, -49], [0.8, 1.7, -51.8]], s: 4.4, fov: 46, wait: 5 },
};

const depotUrl = '/depot?debug&quality=high';

async function fly(studio, name, size, tall) {
  const s = await studio.open(name, depotUrl, size);
  await s.depot();
  s.pointer(false);
  await s.page.evaluate((c) => window.__film.css('film-hide', c), ONLY_3D);
  await s.frozen();
  return s;
}

export const scenes = (studio) => {
  const list = {};
  for (const [suffix, size, tall] of [['', WIDE, false], ['-v', TALL, true]]) {
    // from the road, over the yard, through the door
    list[`arrival${suffix}`] = async () => {
      const s = await fly(studio, `arrival${suffix}`, size);
      const path = [[-9, 8.2, 31], [-4, 4.6, 18], [-0.3, 2.3, 6.5], [0, 1.75, -1.5], [0, 1.9, -6]];
      const at = (k) => {
        const f = Math.min(k * (path.length - 1), path.length - 1.0001);
        const i = Math.floor(f);
        const t = f - i;
        const p = (j) => path[Math.max(0, Math.min(path.length - 1, j))];
        return [0, 1, 2].map((a) => {
          const [p0, p1, p2, p3] = [p(i - 1)[a], p(i)[a], p(i + 1)[a], p(i + 2)[a]];
          return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3);
        });
      };
      await s.look([at(0), [0, 3.6, 0], tall ? 62 : 50]);
      await s.skip(0.5);
      await s.film(7, (k) => {
        const e = mix(k, soft(k), 0.8);
        return s.look([at(e), mix3([0, 3.6, 0], [0, 1.6, -20], Math.min(1, e * 1.25)), tall ? 62 : mix(50, 60, e)]);
      });
      await s.done();
    };
    list[`moves${suffix}`] = async () => {
      for (const [name, m] of Object.entries(MOVES)) {
        const s = await fly(studio, name + suffix, size);
        await s.look([...m.from, m.fov]);
        await s.skip(m.wait ?? 0.3);
        await s.film(m.s, (k) => s.look([mix3(m.from[0], m.to[0], soft(k) * 0.5 + k * 0.5), mix3(m.from[1], m.to[1], soft(k) * 0.5 + k * 0.5), m.fov + (tall ? 14 : 0)]));
        await s.done();
      }
    };
  }

  // walking up to a pile, opening its sheet, adding it
  const visit = (name, size) => async () => {
    const s = await studio.open(name, depotUrl, size);
    await s.depot();
    s.pointer(false);
    await s.frozen();
    const pose = (k) => s.page.evaluate((p) => window.__wd.setPose(p), { x: mix(0, -5.5, k), z: mix(-0.6, -2.2, k), yaw: mix(0, 1.25, k), pitch: mix(-0.04, -0.14, k) });
    await pose(0);
    await s.skip(0.4);
    await s.film(2.2, (k) => pose(soft(k)));
    await s.film(0.5);
    await s.page.keyboard.press('e');
    s.pointer(true);
    await s.film(1);
    await s.click(s.page.getByRole('button', { name: /ajouter au panier/i }).first(), 0.8, 1.3);
    await s.done();
  };
  list.visit = visit('visit', { width: 1600, height: 900, scale: 1.2 });
  list['visit-v'] = visit('visit-v', PHONE);

  const home = (name, size) => async () => {
    const s = await studio.open(name, '/', size);
    await s.warm();
    await s.page.waitForTimeout(3500); // the 3D facade replaces the drawing
    s.pointer(false);
    await s.frozen();
    const top = (i) => s.page.evaluate((n) => document.querySelectorAll('main section')[n].getBoundingClientRect().top + window.scrollY - 64, i);
    await s.film(0.9);
    await s.scroll(await top(1), 0.9);
    await s.film(0.4);
    await s.scroll(await top(2), 0.8);
    await s.film(0.4);
    await s.scroll(await top(4), 1);
    await s.film(1);
    await s.done();
  };
  list.home = home('home', WINDOW);
  list['home-v'] = home('home-v', PHONE);

  const catalogue = (name, size) => async () => {
    const s = await studio.open(name, '/catalogue', size);
    await s.warm();
    if (size.mobile) s.pointer(true);
    await s.frozen();
    await s.film(0.6);
    if (!size.mobile) {
      await s.click(s.page.getByRole('button', { name: 'Agriculture', exact: true }).first(), 0.7, 0.9);
      await s.click(s.page.getByRole('button', { name: 'Serres', exact: true }).first(), 0.6, 0.9);
      await s.film(0.5);
    } else await s.scroll(900, 2.6);
    await s.film(0.4);
    await s.done();
  };
  list.catalogue = catalogue('catalogue', WINDOW);
  list['catalogue-v'] = catalogue('catalogue-v', PHONE);

  // the 3D viewer, turned by hand
  const product = (name, size) => async () => {
    const s = await studio.open(name, '/catalogue/poutre', size);
    await s.warm();
    const section = s.page.getByRole('button', { name: 'Section', exact: true });
    const open3d = s.page.getByRole('button', { name: /voir en 3d/i });
    // compiled once beforehand, so that it appears at once on screen
    await open3d.click();
    await s.page.waitForTimeout(3000);
    await s.page.getByRole('button', { name: /voir l.image/i }).click();
    await s.page.waitForTimeout(400);
    await s.frozen();
    await s.film(0.3);
    await s.click(open3d, 0.5, 0.1);
    await s.page.waitForTimeout(1500);
    await s.film(0.6);
    const box = await s.page.locator('canvas[data-engine]').first().boundingBox();
    s.pointer(false);
    await s.page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await s.page.mouse.down();
    await s.film(1.5, (k) => s.page.mouse.move(box.x + box.width * (0.3 + 0.55 * soft(k)), box.y + box.height * (0.5 + 0.1 * Math.sin(k * Math.PI))));
    await s.page.mouse.up();
    s.pointer(true);
    await s.click(section, 0.4, 1.9);
    await s.done();
  };
  list.product = product('product', WINDOW);
  list['product-v'] = product('product-v', PHONE);

  const project = (name, size) => async () => {
    const s = await studio.open(name, '/configurateur', size);
    const next = s.page.getByRole('button', { name: /suivant/i });
    await s.frozen();
    await s.film(0.4);
    await s.click(s.page.getByRole('button', { name: /serre agricole/i }), 0.6, 0.3);
    const range = s.page.locator('input[type=range]');
    const from = Number(await range.inputValue());
    await s.point(range, 0.3);
    await s.film(1, (k) => range.fill(String(Math.round(mix(from, 30, ease(k))))));
    for (const t of [0.35, 0.3, 0.3, 0.3]) await s.click(next, t, 0.12);
    await s.film(1.8);
    await s.done();
  };
  list.project = project('project', WINDOW);
  list['project-v'] = project('project-v', PHONE);

  // the request is only prepared on screen: nothing is sent
  const quote = (name, size) => async () => {
    const s = await studio.open(name, '/catalogue?debug', size);
    await s.page.evaluate(() => {
      const { cart } = window.__wd;
      cart.getState().addMany([{ productId: 'madrier', quantity: 40 }, { productId: 'poteau-serre', quantity: 24 }, { productId: 'planche', quantity: 60 }]);
      window.__wd.ui.getState().setCartOpen(true);
    });
    await s.page.waitForTimeout(700);
    await s.frozen();
    await s.film(0.9);
    await s.click(s.page.getByRole('dialog').getByRole('button', { name: /devis/i }).first(), 0.5, 0.4);
    await s.type(s.page.locator('#q-customerName'), 'Client exemple', 0.6);
    await s.type(s.page.locator('#q-phone'), '0600000000', 0.4);
    await s.type(s.page.locator('#q-city'), 'Sidi Slimane', 0.5);
    await s.page.locator('#q-consent').evaluate((e) => (e.scrollIntoView({ block: 'center' }), e.click()));
    await s.film(0.3);
    await s.click(s.page.locator('form button[type=submit]'), 0.5, 2.2);
    await s.done();
  };
  list.quote = quote('quote', WINDOW);
  list['quote-v'] = quote('quote-v', PHONE);

  list.solutions = async () => {
    const s = await studio.open('solutions', '/solutions', WINDOW);
    await s.warm();
    s.pointer(false);
    await s.frozen();
    await s.film(0.3);
    await s.scroll(1500, 2.4);
    await s.done();
  };
  list.arabic = async () => {
    const s = await studio.open('arabic', '/', { ...PHONE, lang: 'ar' });
    await s.warm();
    await s.page.waitForTimeout(3500);
    s.pointer(false);
    await s.frozen();
    await s.film(1.2);
    await s.scroll(1900, 3);
    await s.film(0.6);
    await s.done();
  };
  return list;
};
