// Astronomy helpers. All heavy lifting (planets, Moon, rise/set, precession) is done by astronomy-engine (MIT).
// World frame used by the renderer: +X east, +Y up (zenith), +Z south. Looking north is −Z.
import * as A from 'astronomy-engine';
import type { ObjId } from './types';

export const DEG = Math.PI / 180;
export type Vec3 = [number, number, number];
export type Mat3 = [number, number, number, number, number, number, number, number, number]; // row-major

export const BODIES: Record<string, A.Body> = {
  sun: A.Body.Sun, moon: A.Body.Moon, 'planet:mercury': A.Body.Mercury, 'planet:venus': A.Body.Venus, 'planet:mars': A.Body.Mars,
  'planet:jupiter': A.Body.Jupiter, 'planet:saturn': A.Body.Saturn, 'planet:uranus': A.Body.Uranus, 'planet:neptune': A.Body.Neptune, 'planet:pluto': A.Body.Pluto,
};
export const BODY_IDS = Object.keys(BODIES);

/** J2000 equatorial unit vector from RA/Dec in degrees. */
export function equToVec(raDeg: number, decDeg: number): Vec3 {
  const a = raDeg * DEG, d = decDeg * DEG, c = Math.cos(d);
  return [c * Math.cos(a), c * Math.sin(a), Math.sin(d)];
}
export function vecToEqu(v: Vec3): { ra: number; dec: number } {
  const ra = Math.atan2(v[1], v[0]) / DEG;
  return { ra: (ra + 360) % 360, dec: Math.asin(Math.max(-1, Math.min(1, v[2]))) / DEG };
}
export const mul = (m: Mat3, v: Vec3): Vec3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export const mulT = (m: Mat3, v: Vec3): Vec3 => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];

/** Rotation from J2000 equatorial to the local world frame (includes precession and nutation). */
export function skyMatrix(date: Date, lat: number, lon: number): Mat3 {
  const t = A.MakeTime(date), rot = A.Rotation_EQJ_HOR(t, new A.Observer(lat, lon, 0));
  // astronomy-engine horizontal axes: x north, y west, z zenith.
  const col = (x: number, y: number, z: number): Vec3 => { const h = A.RotateVector(rot, new A.Vector(x, y, z, t)); return [-h.y, h.z, -h.x]; };
  const cx = col(1, 0, 0), cy = col(0, 1, 0), cz = col(0, 0, 1);
  return [cx[0], cy[0], cz[0], cx[1], cy[1], cz[1], cx[2], cy[2], cz[2]];
}

/** Altitude (degrees above horizon) and azimuth (degrees clockwise from north) of a world-frame direction. */
export function altAzOf(w: Vec3): { alt: number; az: number } {
  return { alt: Math.asin(Math.max(-1, Math.min(1, w[1]))) / DEG, az: (Math.atan2(w[0], -w[2]) / DEG + 360) % 360 };
}
export function worldFromAltAz(altDeg: number, azDeg: number): Vec3 {
  const a = altDeg * DEG, z = azDeg * DEG, c = Math.cos(a);
  return [c * Math.sin(z), Math.sin(a), -c * Math.cos(z)];
}

export interface BodyState { id: ObjId; ra: number; dec: number; distAu: number; mag: number; phase: number; /** Saturn only: how far its rings are opened toward us, in degrees. */ ringTilt?: number; }

/** Topocentric J2000 position and brightness of the Sun, Moon and planets. */
export function bodyStates(date: Date, lat: number, lon: number): BodyState[] {
  const t = A.MakeTime(date), obs = new A.Observer(lat, lon, 0);
  return BODY_IDS.map(id => {
    const b = BODIES[id], e = A.Equator(b, t, obs, false, true);
    let mag = id === 'sun' ? -26.7 : 0, phase = 1, ringTilt: number | undefined;
    try { const il = A.Illumination(b, t); mag = il.mag; phase = il.phase_fraction; ringTilt = il.ring_tilt ?? undefined; } catch { /* keep defaults */ }
    return { id, ra: e.ra * 15, dec: e.dec, distAu: e.dist, mag, phase, ringTilt };
  });
}

/** J2000 direction of one solar-system body as seen from the place given. */
export function bodyDir(id: ObjId, date: Date, lat: number, lon: number): Vec3 | null {
  const b = BODIES[id]; if (!b) return null;
  const e = A.Equator(b, A.MakeTime(date), new A.Observer(lat, lon, 0), false, true); return equToVec(e.ra * 15, e.dec);
}

export interface JupiterMoon { id: 'io' | 'europa' | 'ganymede' | 'callisto'; ra: number; dec: number; /** Offset from Jupiter in Jupiter radii: east and north positive. */ east: number; north: number; }
/** Where Jupiter's four big moons appear right now, allowing for the time their light takes to reach us. */
export function jupiterMoons(date: Date): JupiterMoon[] {
  const t = A.MakeTime(date), j = A.GeoVector(A.Body.Jupiter, t, true), dist = Math.hypot(j.x, j.y, j.z), jm = A.JupiterMoons(t.AddDays(-dist / A.C_AUDAY));
  const je = vecToEqu([j.x / dist, j.y / dist, j.z / dist]), rad = Math.atan(71492 / (dist * 149597870.7)) / DEG;
  return (['io', 'europa', 'ganymede', 'callisto'] as const).map(id => {
    const m = jm[id], v: Vec3 = [j.x + m.x, j.y + m.y, j.z + m.z], n = Math.hypot(v[0], v[1], v[2]), e = vecToEqu([v[0] / n, v[1] / n, v[2] / n]);
    return { id, ra: e.ra, dec: e.dec, east: (((e.ra - je.ra + 540) % 360) - 180) * Math.cos(je.dec * DEG) / rad, north: (e.dec - je.dec) / rad };
  });
}

/** Moon age as an angle: 0 new, 90 first quarter, 180 full, 270 last quarter. */
export const moonPhaseAngle = (date: Date) => A.MoonPhase(A.MakeTime(date));

export interface RiseSet { rise: Date | null; transit: Date | null; set: Date | null; alwaysUp: boolean; neverUp: boolean; }

/** Next rise / highest point / set after `date` for a body id or a fixed RA/Dec. */
export function riseTransitSet(target: ObjId | { ra: number; dec: number }, date: Date, lat: number, lon: number): RiseSet {
  const obs = new A.Observer(lat, lon, 0), t = A.MakeTime(date);
  let body: A.Body, dec: number | null = null;
  if (typeof target === 'string') body = BODIES[target];
  else { A.DefineStar(A.Body.Star1, target.ra / 15, target.dec, 1000); body = A.Body.Star1; dec = target.dec; }
  const out: RiseSet = { rise: null, transit: null, set: null, alwaysUp: false, neverUp: false };
  if (dec !== null) {
    if (Math.abs(lat + dec) >= 90 && Math.sign(lat) === Math.sign(dec)) out.alwaysUp = true;
    if (Math.abs(lat - dec) >= 90) out.neverUp = true;
  }
  try {
    if (!out.alwaysUp && !out.neverUp) {
      out.rise = A.SearchRiseSet(body, obs, +1, t, 2)?.date ?? null;
      out.set = A.SearchRiseSet(body, obs, -1, t, 2)?.date ?? null;
    }
    out.transit = A.SearchHourAngle(body, obs, 0, t).time.date;
  } catch { /* polar edge cases: leave nulls */ }
  return out;
}

const darkCache = new Map<string, [number, number] | null>();
/** The dark part of the first night whose sunset comes after `after`: from the Sun going `depth` degrees under the horizon
 *  until it climbs back to there. Null when that night never gets so dark. */
export function darkSpan(after: number, lat: number, lon: number, depth: number): [number, number] | null {
  const key = `${Math.round(after / 6e5)}|${lat}|${lon}|${depth}`, hit = darkCache.get(key); if (hit !== undefined) return hit;
  if (darkCache.size > 3000) darkCache.clear();
  const obs = new A.Observer(lat, lon, 0); let out: [number, number] | null = null;
  try {
    const sunset = A.SearchRiseSet(A.Body.Sun, obs, -1, A.MakeTime(new Date(after)), 1.5)?.date ?? null, from = sunset ?? new Date(after);
    const a = A.SearchAltitude(A.Body.Sun, obs, -1, A.MakeTime(from), 1, -depth)?.date ?? null;
    const b = a && (A.SearchAltitude(A.Body.Sun, obs, +1, A.MakeTime(a), 1, -depth)?.date ?? null);
    if (a && b) out = [a.getTime(), b.getTime()];
    else if (!sunset && sunAltitude(from, lat, lon) < -depth) out = [after, after + 864e5];   // polar night
  } catch { /* leave null */ }
  darkCache.set(key, out); return out;
}

export interface NextSeen { at: Date; /** True when it shows in the evening sky, false when it comes up toward the end of the night. */ evening: boolean; }
/** The next moment something that is below the horizon now can really be seen: above the horizon while the sky is dark,
 *  with at least a quarter of an hour of darkness left. `depth` is how far under the horizon the Sun has to be (6 for bright
 *  things, 12 for faint ones). Null when it never rises here, or not within a year. */
export function nextSeen(target: ObjId | { ra: number; dec: number }, from: Date, lat: number, lon: number, depth: number): NextSeen | null {
  const obs = new A.Observer(lat, lon, 0), t0 = from.getTime(); let body: A.Body;
  if (typeof target === 'string') body = BODIES[target];
  else { if (Math.abs(lat - target.dec) >= 90) return null; A.DefineStar(A.Body.Star1, target.ra / 15, target.dec, 1000); body = A.Body.Star1; }
  if (!body) return null;
  const night = (k: number): NextSeen | null => {
    const span = darkSpan(t0 - 16 * 3600e3 + k * 864e5, lat, lon, depth); if (!span) return null;
    const d0 = Math.max(span[0], t0), d1 = span[1] - 15 * 60e3; if (d0 >= d1) return null;
    try {
      const t = A.MakeTime(new Date(d0)), rise = A.SearchRiseSet(body, obs, +1, t, 1.2)?.date.getTime() ?? null, set = A.SearchRiseSet(body, obs, -1, t, 1.2)?.date.getTime() ?? null;
      if (rise == null && set == null) return null;                                   // circumpolar cases are not "below the horizon" for long
      if (set != null && (rise == null || set < rise)) return set - d0 > 15 * 60e3 ? { at: new Date(d0), evening: true } : rise != null && rise < d1 ? { at: new Date(rise), evening: false } : null;
      return rise != null && rise < d1 ? { at: new Date(rise), evening: rise - span[0] < span[1] - rise } : null;
    } catch { return null; }
  };
  // Night by night for a month, then every second night (with a look at the one skipped) up to a year.
  for (let k = 0; k <= 30; k++) { const r = night(k); if (r) return r; }
  for (let k = 32; k <= 370; k += 2) { const r = night(k); if (r) return night(k - 1) ?? r; }
  return null;
}

export interface NightInfo { sunset: Date | null; dusk: Date | null; dawn: Date | null; sunrise: Date | null; }

/** Sunset, end of astronomical twilight, start of morning twilight and sunrise for the night that contains or follows `date`. */
export function nightInfo(date: Date, lat: number, lon: number): NightInfo {
  const obs = new A.Observer(lat, lon, 0);
  // Start the search at local solar noon before `date` so "tonight" is stable all evening and after midnight.
  const start = new Date(date.getTime() - 12 * 3600e3);
  const tryFn = <T,>(f: () => T | null): T | null => { try { return f(); } catch { return null; } };
  const sunset = tryFn(() => A.SearchRiseSet(A.Body.Sun, obs, -1, A.MakeTime(start), 1.5)?.date ?? null);
  const from = A.MakeTime(sunset ?? start);
  return {
    sunset,
    dusk: tryFn(() => A.SearchAltitude(A.Body.Sun, obs, -1, from, 1, -18)?.date ?? null),
    dawn: tryFn(() => A.SearchAltitude(A.Body.Sun, obs, +1, from, 1, -18)?.date ?? null),
    sunrise: tryFn(() => A.SearchRiseSet(A.Body.Sun, obs, +1, from, 1.5)?.date ?? null),
  };
}

/** Sun altitude in degrees (used to decide whether the sky is dark). */
export function sunAltitude(date: Date, lat: number, lon: number): number {
  const t = A.MakeTime(date), obs = new A.Observer(lat, lon, 0), e = A.Equator(A.Body.Sun, t, obs, true, true);
  return A.Horizon(t, obs, e.ra, e.dec, 'normal').altitude;
}

/** Angular separation in degrees between two unit vectors. */
export const sepDeg = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / DEG;

/** Approximate RGB (0–1) for a star from its B−V colour index. */
export function bvToRgb(bv: number): Vec3 {
  const stops: [number, Vec3][] = [[-0.35, [0.61, 0.70, 1.0]], [0.0, [0.80, 0.86, 1.0]], [0.3, [0.97, 0.97, 1.0]], [0.6, [1.0, 0.96, 0.88]], [0.9, [1.0, 0.88, 0.72]], [1.3, [1.0, 0.78, 0.55]], [1.8, [1.0, 0.64, 0.42]]];
  if (bv <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (bv <= stops[i][0]) {
    const [b0, c0] = stops[i - 1], [b1, c1] = stops[i], t = (bv - b0) / (b1 - b0);
    return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
  }
  return stops[stops.length - 1][1];
}

/** Rough spectral class letter from B−V, for stars without catalogue data. */
export const bvToClass = (bv: number) => bv < -0.2 ? 'O/B' : bv < 0.0 ? 'B' : bv < 0.3 ? 'A' : bv < 0.58 ? 'F' : bv < 0.81 ? 'G' : bv < 1.4 ? 'K' : 'M';
