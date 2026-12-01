// One-time start-up: language, catalogues, satellites, purchases, and a quiet location fix when already permitted.
import { loadCatalog } from './core/catalog';
import { refreshTier } from './core/entitlements';
import { setLanguage } from './core/i18n';
import { loadSatellites } from './core/satellites';
import { locate, setDeclinationFor } from './core/sensors';
import { addGift, push, setLocation, useApp } from './core/store';
import { decodeGift } from './core/naming';

export async function boot() {
  await setLanguage(useApp.getState().lang);
  const catalog = await loadCatalog();
  useApp.setState({ catalog });
  // A shared "star name" link: keep it and open its certificate.
  const m = location.hash.match(/^#gift=([\w-]+)/), gift = m ? decodeGift(m[1]) : null;
  if (gift) { addGift(gift); push({ name: 'gift', gid: gift.gid }); history.replaceState(null, '', location.pathname + location.search); }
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
