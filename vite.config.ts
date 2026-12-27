import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fillSiteMeta } from './src/config/siteMeta.ts';

// Fills the link preview tags of index.html.
const siteMeta = (mode: string): Plugin => ({
  name: 'site-meta',
  transformIndexHtml: { order: 'pre', handler: (html) => fillSiteMeta(html, loadEnv(mode, process.cwd(), 'VITE_')) },
});

// `--mode single` produces one self-contained index.html (used for the hosted preview).
export default defineConfig(({ mode }) => ({
  // GitHub Pages serves from /<repo>/ — the workflow sets VITE_BASE.
  base: process.env.VITE_BASE || '/',
  plugins: [siteMeta(mode), react(), tailwindcss(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 1600,
    rollupOptions:
      mode === 'single'
        ? undefined
        : {
            output: {
              // three.js and R3F in their own long-cached chunks
              manualChunks: (id: string) =>
                id.includes('node_modules/three/') ? 'three' : /node_modules\/(@react-three|three-stdlib)/.test(id) ? 'r3f' : undefined,
            },
          },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
}));
