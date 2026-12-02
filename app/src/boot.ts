// One-time start-up: language, catalogues, satellites, purchases, and a quiet location fix when already permitted.
import { loadCatalog } from './core/catalog';
import { refreshTier } from './core/entitlements';
import { setLanguage } from './core/i18n';
import { loadSatellites } from './core/satellites';
import { loadSmallBodies } from './core/smallbodies';
import { loadMoons } from './core/moons';
import { locate, setDeclinationFor } from './core/sensors';
import { addGift, push, setLocation, useApp } from './core/store';
import { decodeGift } from './core/naming';

/** Installed on an iPhone's home screen, the page can come up shorter than the screen by the height of the status
 *  bar, which leaves an empty band under the bottom bar. When that is the case, size the app to the real screen. */
function fitHomeScreenApp() {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const apply = () => {
    const portrait = window.innerWidth < window.innerHeight, full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height), short = full - window.innerHeight;
    if (standalone && short > 0 && short < 90) document.documentElement.style.setProperty('--app-h', full + 'px'); else document.documentElement.style.removeProperty('--app-h');
  };
  apply(); window.addEventListener('resize', apply); window.addEventListener('orientationchange', () => window.setTimeout(apply, 300));
}

export async function boot() {
  fitHomeScreenApp();
  await setLanguage(useApp.getState().lang);
  const catalog = await loadCatalog();
  useApp.setState({ catalog });
  // A shared "star name" link: keep it and open its certificate.
  const m = location.hash.match(/^#gift=([\w-]+)/), gift = m ? decodeGift(m[1]) : null;
  if (gift) { addGift(gift); push({ name: 'gift', gid: gift.gid }); history.replaceState(null, '', location.pathname + location.search); }
  // Until the person shares or picks a place, start from the city their time zone is named after (or, failing that,
  // from the longitude the clock implies): close enough for the sky to look right, wherever they are.
  if (useApp.getState().location.source === 'default') {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '', name = tz.split('/').pop()!.replace(/_/g, ' ').toLowerCase();
      const alias: Record<string, string> = { kolkata: 'mumbai', calcutta: 'mumbai', saigon: 'ho chi minh city', kiev: 'kyiv' };
      const city = catalog.cities.find(c => c.n.en.toLowerCase() === (alias[name] ?? name));
      if (city) useApp.setState({ location: { lat: city.lat, lon: city.lon, name: '', source: 'default' } });
      else { const lon = -new Date().getTimezoneOffset() / 4; useApp.setState({ location: { lat: tz.startsWith('Australia') || tz.startsWith('Pacific/Auckland') ? -34 : 38, lon: Math.max(-180, Math.min(180, lon)), name: '', source: 'default' } }); }
    } catch { /* keep the built-in starting point */ }
  }
  const loc = useApp.getState().location; setDeclinationFor(loc.lat, loc.lon);
  void loadSatellites().then(ok => { if (ok) useApp.setState(s => ({ satVersion: s.satVersion + 1 })); });
  void loadSmallBodies().then(ok => { if (ok) useApp.setState(s => ({ satVersion: s.satVersion + 1 })); });
  void loadMoons().then(ok => { if (ok) useApp.setState(s => ({ satVersion: s.satVersion + 1 })); });
  void refreshTier();
  // Never prompt for location on launch; only use it silently if the user allowed it before.
  if (loc.source !== 'manual') {
    try {
      const st = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
      if (st?.state === 'granted') { const here = await locate(); setLocation(here); setDeclinationFor(here.lat, here.lon); }
    } catch { /* permissions API missing: the user can pick a location from the top bar */ }
  }
}
