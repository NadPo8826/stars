import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps every URL relative, so the same build runs from a web host, inside Capacitor (iOS/Android) and as a preview page.
// Each build carries a stamp and publishes it as version.json, so a page left open on a phone can tell that a newer build is out.
const BUILD = String(Date.now());
// The public website (WEB_CSP=1 in the deploy workflow) gets a content security policy: the page may run only its own
// scripts and talk only to the services it uses. The store apps are built without it.
const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "connect-src 'self' https://*.wikipedia.org https://api.met.no https://celestrak.org", "object-src 'none'", "base-uri 'self'", "form-action 'none'"].join('; ');
const webCsp = () => ({ name: 'web-csp', transformIndexHtml: (html: string) => process.env.WEB_CSP === '1'
  ? html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">\n<meta name="referrer" content="strict-origin-when-cross-origin">`) : html });
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [react(), webCsp(), { name: 'build-stamp', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) }); } }],
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  server: { host: true },
});
