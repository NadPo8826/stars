import type { CapacitorConfig } from '@capacitor/cli';

// appId is a placeholder: change it to your own reverse-domain id before the first store upload (it cannot change afterwards).
const config: CapacitorConfig = {
  appId: 'app.nocturne.skymap',
  appName: 'Nocturne',
  webDir: 'dist',
  backgroundColor: '#060918',
  ios: { contentInset: 'never' },
};
export default config;
