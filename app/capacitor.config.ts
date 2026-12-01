import type { CapacitorConfig } from '@capacitor/cli';

// appId is a placeholder: change it to your own reverse-domain id before the first store upload (it cannot change afterwards).
const config: CapacitorConfig = {
  appId: 'app.starloom.skymap',
  appName: 'Starloom',
  webDir: 'dist',
  backgroundColor: '#060918',
  ios: { contentInset: 'never' },
  // Routes fetch() through native code inside the store apps, so satellite orbits can be read from CelesTrak without browser cross-site limits.
  plugins: { CapacitorHttp: { enabled: true } },
};
export default config;
