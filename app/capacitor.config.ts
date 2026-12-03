import type { CapacitorConfig } from '@capacitor/cli';

// appId is a placeholder: change it to your own reverse-domain id before the first store upload (it cannot change afterwards).
const config: CapacitorConfig = {
  appId: 'app.starloom.skymap',
  appName: 'Starloom',
  webDir: 'dist',
  backgroundColor: '#060918',
  ios: { contentInset: 'never' },
  // Keeps the page clear of the status and navigation bars on Android 15 and later, where apps draw edge to edge.
  android: { adjustMarginsForEdgeToEdge: 'force' },
  // Routes fetch() through native code inside the store apps, so satellite orbits can be read from CelesTrak without browser cross-site limits.
  plugins: { CapacitorHttp: { enabled: true }, LocalNotifications: { smallIcon: 'ic_stat_star', iconColor: '#F2C879' } },
};
export default config;
