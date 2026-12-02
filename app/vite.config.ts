import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps every URL relative, so the same build runs from a web host, inside Capacitor (iOS/Android) and as a preview page.
// Each build carries a stamp and publishes it as version.json, so a page left open on a phone can tell that a newer build is out.
const BUILD = String(Date.now());
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [react(), { name: 'build-stamp', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) }); } }],
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  server: { host: true },
});
