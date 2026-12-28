import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Every publish is one run of the deploy workflow, so its number goes up by itself.
const build = { n: Number(process.env.GITHUB_RUN_NUMBER ?? 0), date: new Date().toISOString() };

/** Tells the page and a small file on the site which version they are (src/update.ts). */
const version: Plugin = {
  name: 'version',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'build', content: String(build.n) }, injectTo: 'head' }],
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(build) });
  },
};

export default defineConfig({
  base: './',
  plugins: [version],
  define: { __BUILD__: JSON.stringify(build) },
  // three.js alone is ~600 kB minified; fine for a prototype.
  build: { chunkSizeWarningLimit: 900 },
  server: { host: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
