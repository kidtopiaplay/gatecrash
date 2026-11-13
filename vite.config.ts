import { defineConfig } from 'vite';

// base: './' is load-bearing: the bundle runs unmodified under /g/gatecrash/ on the site
// and at the root in dev (design §12).
export default defineConfig({
  base: './',
  server: { port: 5191, host: true },
  preview: { port: 4191 },
  build: {
    target: 'es2020',
    // Three.js alone is ~600 kB minified; the < 2 MiB total budget is the real gate.
    chunkSizeWarningLimit: 2000,
  },
});
