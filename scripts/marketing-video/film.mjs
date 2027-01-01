// node scripts/marketing-video/film.mjs <folder> [scene,scene…] [--draft]
import { studio } from './camera.mjs';
import { scenes } from './scenes.mjs';

const [out, only] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const stage = await studio({ draft: process.argv.includes('--draft'), out });
const list = scenes(stage);
const queue = only ? only.split(',') : Object.keys(list);
let failed = 0;
// a few at a time: they share the graphics card
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) await list[name]().catch((e) => (failed++, console.error(name, 'FAILED', e.message.slice(0, 400))));
  }),
);
await stage.close();
process.exit(failed ? 1 : 0);
