// Second half of `npm run build`: writes one readable page per address into dist/ (see src/prerender.tsx).
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createServer, loadEnv } from 'vite';

process.env.NODE_ENV = 'production';
const mode = 'production';
const vite = await createServer({ mode, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const { renderSite } = await vite.ssrLoadModule('/src/prerender.tsx');
  const { siteUrlOf } = await vite.ssrLoadModule('/src/config/siteMeta.ts');
  const dist = vite.config.build.outDir;
  const files = await renderSite(await readFile(join(dist, 'index.html'), 'utf8'), siteUrlOf(loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL));
  // pictures were rendered with their source address: point them at the built files
  const { base } = vite.config;
  const manifestDir = join(dist, '.vite');
  const manifest = JSON.parse(await readFile(join(manifestDir, 'manifest.json'), 'utf8'));
  const built = (html) =>
    html.replaceAll(new RegExp(`${base}(src/assets/[\\w./-]+)`, 'g'), (_, source) => {
      if (!manifest[source]) throw new Error(`${source} is missing from the build`);
      return base + manifest[source].file;
    });
  await rm(manifestDir, { recursive: true });
  for (const [name, source] of Object.entries(files)) {
    const content = built(source);
    const path = join(dist, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  console.log(`prerender: ${Object.keys(files).length} files written to ${dist}/`);
} catch (e) {
  console.error('prerender: the pages could not be generated', e);
  process.exitCode = 1;
} finally {
  await vite.close();
}
