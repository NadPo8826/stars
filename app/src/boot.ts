import {initWidgets} from "./core/widgets";
// One-time start-up: language, catalogues, satellites, purchases, and a quiet location fix when already permitted.
import { loadCatalog } from './core/catalog';
import { refreshTier } from './core/entitlements';
import { setLanguage } from './core/i18n';
import { loadSatellites } from './core/satellites';
import { loadSmallBodies } from './core/smallbodies';
import { loadMoons } from './core/moons';
import { locate, setDeclinationFor } from './core/sensors';
import { addGift, close3d, push, setLocation, syncPublicNames, useApp } from './core/store';
import { decodeGift } from './core/naming';
import { closePaywall, useEntitlements } from './core/entitlements';
import { darkStatusBar, noteDayOfUse, onNativeBack } from './core/native';
import { initAlerts, refreshAlerts } from './core/alerts';
import { endTour, useTour } from './ui/Tour';
import { skyRef } from './ui/common';
import type { ObjId } from './core/types';

/** Android's back button closes the topmost thing that is open. False means only the sky is left. */
function goBack(): boolean {
  const s = useApp.getState();
  if (useEntitlements.getState().paywallFor) { closePaywall(); return true; }
  if (s.view3d) { close3d(); return true; }
  if (s.stack.length) { useApp.setState({ stack: s.stack.slice(0, -1) }); return true; }
  if (s.timePanel) { useApp.setState({ timePanel: false }); return true; }
  if (useTour.getState().on) { endTour(); return true; }
  if (s.guide) { useApp.setState({ guide: null }); return true; }
  if (s.selected) { useApp.setState({ selected: null }); return true; }
  return false;
}
/** A tapped notification: show what it was about. */
function openFromAlert(obj: ObjId) {
  useApp.setState({ stack: [], selected: obj, timePanel: false, view3d: null });
  window.setTimeout(() => skyRef.current?.flyTo(obj), 700);
}

/** Installed on an iPhone's home screen, the page can come up shorter than the screen by about the height of the
 *  status bar, with a band under it that the page cannot draw on. The home indicator then sits in that band, not over
 *  the page, so the bottom bars need no extra safe-area margin: mark the case and let the styles drop it. (Stretching
 *  the page over the band was tried and does not work: whatever extends past the page's own bottom edge is cut off.) */
function fitHomeScreenApp() {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const apply = () => {
    const portrait = window.innerWidth < window.innerHeight, full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height), short = full - window.innerHeight;
    document.documentElement.classList.toggle('short-view', standalone && short > 20 && short < 90);
  };
  apply(); window.addEventListener('resize', apply); window.addEventListener('orientationchange', () => window.setTimeout(apply, 300));
}

/** Set by the opening screen once its animation has begun, so that an update which reloads the page after that can say so. */
export const opening = { begun: false };
const RESUME = 'starloom.resume';
/** True when this page is the reload of an update that cut into the opening animation: the animation is not played a second time. */
export const resumedAfterUpdate = (() => { try { const v = sessionStorage.getItem(RESUME) === '1'; sessionStorage.removeItem(RESUME); return v; } catch { return false; } })();

/** An installed web app keeps its old page alive for days. When the server has a newer build, load it (once per build, so it can never loop).
 *  When it does reload, the promise never settles, so nothing that waits for the check starts on a page that is about to go. */
async function checkForUpdate(): Promise<void> {
  if (import.meta.env.DEV) return;
  try {
    const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
    const build = String((await r.json())?.build ?? ''); if (!build || build === __BUILD__) return;
    if (sessionStorage.getItem('starloom.update') === build) return;
    sessionStorage.setItem('starloom.update', build);
    if (opening.begun) sessionStorage.setItem(RESUME, '1');
    const u = new URL(location.href); u.searchParams.set('v', build); location.replace(u.toString());   // a new address, so the cached page is not reused
    return new Promise<void>(() => { /* leaving this page */ });
  } catch { /* offline: keep the build we have */ }
}

/** The check made as the app opens. The opening animation waits briefly for it, so an update lands before the animation and not in the middle of it. */
export const updateChecked = checkForUpdate();

export async function boot() {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkForUpdate(); });
  fitHomeScreenApp();
  void onNativeBack(goBack); void darkStatusBar(); noteDayOfUse();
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
  void syncPublicNames();   // does nothing while public names are switched off
  void initAlerts(openFromAlert);
  void initWidgets().catch(()=>{});
  // Alerts are worked out again once the orbits and the purchase state are known.
  void loadSatellites().then(ok => { if (ok) useApp.setState(s => ({ satVersion: s.satVersion + 1 })); void refreshAlerts(); });
  void loadSmallBodies().then(ok => { if (ok) useApp.setState(s => ({ satVersion: s.satVersion + 1 })); });
  void loadMoons().then(ok => { if (ok) useApp.setState(s => ({ satVersion: s.satVersion + 1 })); });
  void refreshTier().then(() => refreshAlerts());
  // Never prompt for location on launch; only use it silently if the user allowed it before.
  if (loc.source !== 'manual') {
    try {
      const st = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
      if (st?.state === 'granted') { const here = await locate(); setLocation(here); setDeclinationFor(here.lat, here.lon); }
    } catch { /* permissions API missing: the user can pick a location from the top bar */ }
  }
}
