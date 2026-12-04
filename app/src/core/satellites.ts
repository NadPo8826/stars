// Satellites: orbital elements from CelesTrak (free, refreshed daily), propagated on the device with satellite.js (SGP4).
// Elements are cached, so the layer keeps working offline for about two weeks after the last refresh.
import * as sat from 'satellite.js';
import * as A from 'astronomy-engine';
import type { Vec3 } from './astro';
import { sunAltitude, worldFromAltAz } from './astro';
import type { ObjId } from './types';
import { isNative, PUBLIC_SITE } from './native';
import { assetUrl } from './catalog';

// Preferred source: data/tle.txt on the app's own host, refreshed daily by the deploy workflow (no cross-site request,
// and CelesTrak is asked once a day instead of once per user). Fallback: CelesTrak directly.
const OWN = 'data/tle.txt';
const SOURCES = ['https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle', 'https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=tle'];
const KEY = 'starloom.tle', MAX_AGE = 12 * 3600e3, STALE = 14 * 86400e3;
export const ISS_ID: ObjId = 'sat:25544';

interface Sat { id: ObjId; norad: string; name: string; rec: sat.SatRec; }
let sats: Sat[] = [];
let loadedAt = 0;

function parse(tle: string) {
  const lines = tle.split(/\r?\n/).map(l => l.trimEnd()).filter(Boolean), out = new Map<string, Sat>();
  for (let i = 0; i + 2 < lines.length; i += 3) {
    if (!lines[i + 1].startsWith('1 ') || !lines[i + 2].startsWith('2 ')) { i -= 2; continue; }
    try { const rec = sat.twoline2satrec(lines[i + 1], lines[i + 2]), norad = lines[i + 1].slice(2, 7).trim(); out.set(norad, { id: 'sat:' + norad, norad, name: lines[i].trim(), rec }); } catch { /* skip a bad record */ }
  }
  return [...out.values()];
}

/** Loads orbits from cache and refreshes them from the network when they are old. Returns true if any are available. */
export async function loadSatellites(): Promise<boolean> {
  try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.at < STALE) { sats = parse(c.tle); loadedAt = c.at; } } catch { /* no cache */ }
  if (Date.now() - loadedAt > MAX_AGE) {
    try {
      const get = async (u: string) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status)); return r.text(); };
      const tryGet = (u: string) => get(u).catch(() => ''), good = (x: string) => parse(x).length >= 5;
      // The site's copy is refreshed every day. Inside the store apps the copy packed with the app grows old, so it is only the last resort there.
      let tle = await tryGet(isNative ? PUBLIC_SITE + OWN : assetUrl(OWN));
      if (!good(tle)) tle = await Promise.all(SOURCES.map(get)).then(a => a.join('\n'), () => '');
      if (!good(tle) && isNative) tle = await tryGet(assetUrl(OWN));
      const parsed = parse(tle);
      if (parsed.length) { sats = parsed; loadedAt = Date.now(); try { localStorage.setItem(KEY, JSON.stringify({ at: loadedAt, tle })); } catch { /* storage full or blocked */ } }
    } catch { /* offline or blocked: keep whatever the cache had */ }
  }
  return sats.length > 0;
}
export const satCount = () => sats.length;
/** Every satellite the app knows, for search. */
export const satList = (): { id: ObjId; name: string }[] => sats.map(s => ({ id: s.id, name: s.name }));
export const satName = (id: ObjId) => sats.find(s => s.id === id)?.name ?? '';

interface Look { alt: number; az: number; rangeKm: number; heightKm: number; speedKms: number; sunlit: boolean; }
function look(s: Sat, date: Date, obs: sat.GeodeticLocation, sunEci: Vec3): Look | null {
  const pv = sat.propagate(s.rec, date); const p = pv.position;
  if (!p || typeof p === 'boolean') return null;
  const gmst = sat.gstime(date), la = sat.ecfToLookAngles(obs, sat.eciToEcf(p, gmst));
  // Cylindrical Earth-shadow test: behind the Earth as seen from the Sun and within one Earth radius of the axis.
  const d = p.x * sunEci[0] + p.y * sunEci[1] + p.z * sunEci[2];
  const perp = Math.hypot(p.x - d * sunEci[0], p.y - d * sunEci[1], p.z - d * sunEci[2]);
  const v = pv.velocity && typeof pv.velocity !== 'boolean' ? Math.hypot(pv.velocity.x, pv.velocity.y, pv.velocity.z) : 0;
  return { alt: la.elevation * 180 / Math.PI, az: (la.azimuth * 180 / Math.PI + 360) % 360, rangeKm: la.rangeSat, heightKm: Math.hypot(p.x, p.y, p.z) - 6371, speedKms: v, sunlit: !(d < 0 && perp < 6371) };
}
function sunDir(date: Date): Vec3 {
  const v = A.GeoVector(A.Body.Sun, A.MakeTime(date), false), n = Math.hypot(v.x, v.y, v.z);
  return [v.x / n, v.y / n, v.z / n];   // J2000 vs the TEME frame of SGP4 differ by well under a degree: fine for a shadow test
}
const observer = (lat: number, lon: number): sat.GeodeticLocation => ({ latitude: lat * Math.PI / 180, longitude: lon * Math.PI / 180, height: 0 });

export interface SatNow { id: ObjId; name: string; dir: Vec3; sunlit: boolean; alt: number; }
/** Directions of every satellite above the horizon. `label` decides which ones carry a name on the map. */
export function satellitesNow(date: Date, lat: number, lon: number, label: (id: ObjId, rawName: string) => string): SatNow[] {
  if (!sats.length) return [];
  const obs = observer(lat, lon), sun = sunDir(date), out: SatNow[] = [];
  for (const s of sats) { const l = look(s, date, obs, sun); if (!l || l.alt < 0) continue; out.push({ id: s.id, name: label(s.id, s.name), dir: worldFromAltAz(l.alt, l.az), sunlit: l.sunlit, alt: l.alt }); }
  return out;
}
export function satInfo(id: ObjId, date: Date, lat: number, lon: number): Look | null {
  const s = sats.find(x => x.id === id); return s ? look(s, date, observer(lat, lon), sunDir(date)) : null;
}

/** Minutes for one trip around the Earth. */
export function satPeriodMin(id: ObjId): number | null { const s = sats.find(x => x.id === id); return s && s.rec.no > 0 ? 2 * Math.PI / s.rec.no : null; }

export interface Pass { id: ObjId; start: Date; end: Date; peak: Date; maxAlt: number; azAtPeak: number; }
/** Visible passes: satellite at least 10° up and sunlit while the observer is in twilight or darkness. */
export function visiblePasses(id: ObjId, from: Date, hours: number, lat: number, lon: number): Pass[] {
  const s = sats.find(x => x.id === id); if (!s) return [];
  const obs = observer(lat, lon), out: Pass[] = []; let cur: Pass | null = null;
  for (let t = from.getTime(), end = t + hours * 3600e3; t < end; t += 20e3) {
    const d = new Date(t), l = look(s, d, obs, sunDir(d));
    const ok = !!l && l.alt > 10 && l.sunlit && sunAltitude(d, lat, lon) < -6;
    if (ok && l) { if (!cur) cur = { id, start: d, end: d, peak: d, maxAlt: l.alt, azAtPeak: l.az }; cur.end = d; if (l.alt > cur.maxAlt) { cur.maxAlt = l.alt; cur.peak = d; cur.azAtPeak = l.az; } }
    else if (cur) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out;
}

export type PassSky = 'dark' | 'dusk' | 'dawn' | 'day';
export interface FullPass extends Pass {
  /** Compass directions where it comes into view and where it leaves. */
  azStart: number; azEnd: number;
  /** How light the sky is at the peak. */
  sky: PassSky;
  /** True when it can really be seen: lit by the Sun while the sky here is dark enough. */
  seen: boolean;
  /** Why not, otherwise: the Sun is up here, or the satellite is in the Earth's shadow. */
  why: 'day' | 'shadow' | null;
}
const fullCache = new Map<string, FullPass[]>();
/** Every pass in the coming `hours` that climbs at least 10° above the horizon, whether or not it can be seen.
 *  For a pass that can be seen, the times are those of the part that is visible. Kept for the hour. */
export function allPasses(id: ObjId, from: Date, hours: number, lat: number, lon: number): FullPass[] {
  const s = sats.find(x => x.id === id); if (!s || !(s.rec.no > 0) || 2 * Math.PI / s.rec.no > 225) return [];   // low orbits only: the high ones do not "pass"
  const key = `${id}|${Math.floor(from.getTime() / 3600e3)}|${hours}|${lat.toFixed(1)}|${lon.toFixed(1)}|${loadedAt}`, hit = fullCache.get(key); if (hit) return hit;
  if (fullCache.size > 12) fullCache.clear();
  const obs = observer(lat, lon), out: FullPass[] = [], COARSE = 60e3, FINE = 10e3, t0 = from.getTime(), end = t0 + hours * 3600e3;
  let sun = sunDir(from), sunAt = t0;
  const at = (t: number) => { if (Math.abs(t - sunAt) > 600e3) { sun = sunDir(new Date(t)); sunAt = t; } return look(s, new Date(t), obs, sun); };
  for (let t = t0; t < end; t += COARSE) {
    if ((at(t)?.alt ?? -90) <= 0) continue;
    let a = t; while (a - FINE >= t0 && (at(a - FINE)?.alt ?? -90) > 0) a -= FINE;   // back to where it came over the horizon
    // The Sun's height here hardly bends over a few minutes: two readings and a straight line between them.
    const s0 = sunAltitude(new Date(a), lat, lon), s1 = sunAltitude(new Date(a + 600e3), lat, lon), sunAlt = (u: number) => s0 + (s1 - s0) * (u - a) / 600e3;
    const high: { u: number; alt: number; az: number; ok: boolean }[] = []; let u = a;
    for (; u < a + 1800e3; u += FINE) { const l = at(u); if (!l || l.alt <= 0) break; if (l.alt > 10) high.push({ u, alt: l.alt, az: l.az, ok: l.sunlit && sunAlt(u) < -6 }); }
    t = u;
    if (!high.length) continue;
    const vis = high.filter(h => h.ok), seen = vis.length >= 2, part = seen ? vis : high, peak = part.reduce((m, h) => (h.alt > m.alt ? h : m)), sa = sunAlt(peak.u);
    out.push({ id, start: new Date(part[0].u), end: new Date(part[part.length - 1].u), peak: new Date(peak.u), maxAlt: peak.alt, azAtPeak: peak.az, azStart: part[0].az, azEnd: part[part.length - 1].az,
      sky: sa >= -6 ? 'day' : sa < -12 ? 'dark' : s1 < s0 ? 'dusk' : 'dawn', seen, why: seen ? null : sa >= -6 ? 'day' : 'shadow' });
  }
  fullCache.set(key, out); return out;
}

const passCache = new Map<string, Pass | null>();
/** The next pass in which the satellite can actually be seen (sunlit, in a dark sky), within three days. Cached for the hour. */
export function nextVisiblePass(id: ObjId, from: Date, lat: number, lon: number): Pass | null {
  const key = `${id}|${Math.floor(from.getTime() / 3600e3)}|${lat.toFixed(1)}|${lon.toFixed(1)}`;
  if (!passCache.has(key)) { if (passCache.size > 60) passCache.clear(); passCache.set(key, visiblePasses(id, from, 72, lat, lon)[0] ?? null); }
  return passCache.get(key) ?? null;
}
