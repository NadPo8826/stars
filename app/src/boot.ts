// One-time start-up: language, catalogues, satellites, purchases, and a quiet location fix when already permitted.
import { loadCatalog } from './core/catalog';
import { refreshTier } from './core/entitlements';
import { setLanguage } from './core/i18n';
import { loadSatellites } from './core/satellites';
import { locate, setDeclinationFor } from './core/sensors';
import { setLocation, useApp } from './core/store';

export async function boot() {
  await setLanguage(useApp.getState().lang);
  const catalog = await loadCatalog();
  useApp.setState({ catalog });
  const loc = useApp.getState().location; setDeclinationFor(loc.lat, loc.lon);
  void loadSatellites().then(ok => { if (ok) useApp.setState(s => ({ satVersion: s.satVersion + 1 })); });
  void refreshTier();
  // Never prompt for location on launch; only use it silently if the user allowed it before.
  if (loc.source !== 'manual') {
    try {
      const st = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
      if (st?.state === 'granted') { const here = await locate(); setLocation(here); setDeclinationFor(here.lat, here.lon); }
    } catch { /* permissions API missing: the user can pick a location from the top bar */ }
  }
}
