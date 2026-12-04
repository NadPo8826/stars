// "When can I see it?" for anything that is not a satellite: the hours it is up in a dark sky on the coming night,
// the day it comes back when it is hidden for a while, and the months in which it is best placed in the evening.
import * as A from 'astronomy-engine';
import { altAzOf, BODIES, darkSpan, equToVec, mul, nextSeen, skyMatrix, sunAltitude, type NextSeen } from './astro';
import type { ObjId, SkyObj } from './types';

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
type Target = ObjId | { ra: number; dec: number };

/** Height and compass direction of a target at one moment. */
export function altAzAt(target: Target, d: Date, lat: number, lon: number): { alt: number; az: number } {
  if (typeof target !== 'string') return altAzOf(mul(skyMatrix(d, lat, lon), equToVec(target.ra, target.dec)));
  const t = A.MakeTime(d), obs = new A.Observer(lat, lon, 0), e = A.Equator(BODIES[target], t, obs, true, true), h = A.Horizon(t, obs, e.ra, e.dec, 'normal');
  return { alt: h.altitude, az: h.azimuth };
}

export interface SeenWindow { from: Date; to: Date; top: Date; topAlt: number; topAz: number; /** The sky gets properly dark during it. */ deep: boolean; /** It belongs to the evening more than to the end of the night. */ evening: boolean; }
export interface Outlook {
  /** Never rises here, or never sets. */
  never: boolean; always: boolean;
  /** The hours it can be seen on the coming night (or what is left of this one). */
  window: SeenWindow | null;
  /** When there is no such window: the next time it can be seen, with the direction to look in. */
  back: (NextSeen & { az: number }) | null;
  /** For stars, constellations and deep-sky objects: first and last month of its best evenings, and how it stands then. */
  season: { from: Date; to: Date; topAlt: number; south: boolean } | null;
}

/** How far under the horizon the Sun has to be for this object: planets and the brightest stars show in twilight. */
export const darkDepth = (o: SkyObj) => (o.id === 'moon' ? 0 : o.kind === 'planet' || (o.kind === 'star' && o.mag <= 1.5) ? 6 : 12);

export function outlook(o: SkyObj, now: Date, lat: number, lon: number): Outlook {
  const body = o.kind === 'planet' || o.id === 'moon', target: Target = body ? o.id : { ra: o.ra, dec: o.dec }, depth = darkDepth(o), t0 = now.getTime();
  const never = !body && Math.abs(lat - o.dec) >= 90, always = !body && Math.abs(lat + o.dec) >= 90 && Math.sign(lat) === Math.sign(o.dec);
  const out: Outlook = { never, always, window: null, back: null, season: null };
  if (never) return out;
  for (let k = 0; k < 3; k++) {
    const span = darkSpan(t0 - 16 * HOUR + k * DAY, lat, lon, depth); if (!span) continue;
    if (span[1] < t0 + 15 * MIN) continue;   // that night is over
    const d0 = Math.max(span[0], t0), d1 = span[1], STEP = 5 * MIN;
    type Run = { a: number; b: number; top: number; alt: number; az: number };
    let best = null as Run | null, cur = null as Run | null;
    for (let u = d0; ; u += STEP) {
      const last = u >= d1, at = Math.min(u, d1), p = altAzAt(target, new Date(at), lat, lon);
      if (p.alt > 0) { if (!cur) cur = { a: at, b: at, top: at, alt: p.alt, az: p.az }; cur.b = at; if (p.alt > cur.alt) { cur.alt = p.alt; cur.top = at; cur.az = p.az; } }
      if ((p.alt <= 0 || last) && cur) { if (cur.b - cur.a >= 15 * MIN && (!best || cur.b - cur.a > best.b - best.a)) best = cur; cur = null; }
      if (last) break;
    }
    if (best) out.window = { from: new Date(best.a), to: new Date(best.b), top: new Date(best.top), topAlt: best.alt, topAz: best.az,
      deep: depth >= 12 || sunAltitude(new Date(best.top), lat, lon) < -12, evening: best.a - span[0] <= span[1] - best.b };
    break;   // only the coming night counts here
  }
  if (!out.window) { const n = nextSeen(target, now, lat, lon, depth); if (n) out.back = { ...n, az: altAzAt(target, new Date(n.at.getTime() + 20 * MIN), lat, lon).az }; }
  if (!body && Math.abs(o.dec) < 78) {   // right by the pole the seasons make no difference
    // It stands highest at midnight when the Sun is on the opposite side of the sky. From then on, for about two months, it is high in the evening.
    const y = now.getFullYear(), equinox = Date.UTC(y, 2, 20, 12), mid = equinox + (((o.ra - 180) % 360 + 360) % 360) / 360 * 365.2422 * DAY;
    out.season = { from: new Date(mid), to: new Date(mid + 61 * DAY), topAlt: 90 - Math.abs(lat - o.dec), south: o.dec < lat };
  }
  return out;
}
