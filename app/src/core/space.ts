// The stars as places in space, for the flight to the stars: where each one is, how bright it really is, how big it is,
// and how it looks from anywhere along the way. Data from public/data/space.bin (see scripts/build-space.mjs).
// Units: parsecs for positions (1 pc = 3.2616 light-years), the Sun at the origin, J2000 equatorial axes as in astro.ts.
import { Constellation as constellationAt } from 'astronomy-engine';
import { assetUrl, getObj, nameOf, type Catalog } from './catalog';
import { starFacts, type StarFacts } from './content';
import { tempFromBv } from './model3d';
import type { ObjId } from './types';

export const LY_PER_PC = 3.26156;
export const AU_PER_PC = 206264.806;
/** The Sun's radius in parsecs. */
export const RSUN_PC = 6.957e5 / 3.0857e13;
/** Seconds that light takes to cross one parsec. */
export const LIGHT_S_PER_PC = 3.26156 * 365.25 * 86400;
/** The Sun's absolute visual magnitude and its bolometric one (IAU 2015). */
const SUN_ABS = 4.83, SUN_BOL = 4.74;

export interface Space {
  n: number;
  x: Float32Array; y: Float32Array; z: Float32Array;
  absMag: Float32Array; ci: Float32Array;
  /** HIP number → star index, for the stars the sky map lists. The Sun is index 0. */
  byHip: Map<number, number>;
  hipOf: Int32Array;
  /** English names of stars that are not on the sky map (Proxima Centauri, Barnard's Star…), by index. */
  extraNames: Map<number, string>;
}
const EXTRA_HE: Record<string, string> = { 'Proxima Centauri': 'פרוקסימה קנטאורי', "Barnard's Star": 'הכוכב של ברנרד', "Kapteyn's Star": 'הכוכב של קפטיין', "Luyten's Star": 'הכוכב של לויטן', "Van Maanen's Star": 'הכוכב של ואן מאנן', "Teegarden's Star": 'הכוכב של טיגרדן' };
/** Name of a star that only the 3D map knows. */
export const extraName = (sp: Space, i: number, lang: string) => { const n = sp.extraNames.get(i); return n && lang === 'he' ? EXTRA_HE[n] ?? n : n ?? ''; };

let spaceP: Promise<Space> | null = null;
/** Loads the 3D star map once (about 1.6 MB). */
export function loadSpace(): Promise<Space> {
  spaceP ??= Promise.all([
    fetch(assetUrl('data/space.bin')).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }),
    fetch(assetUrl('data/space-names.json')).then(r => r.ok ? r.json() as Promise<Record<string, string>> : {}).catch(() => ({})),
  ]).then(([buf, names]) => { const sp = parseSpace(buf); for (const [i, n] of Object.entries(names as Record<string, string>)) sp.extraNames.set(+i, n); return sp; });
  spaceP.catch(() => { spaceP = null; });
  return spaceP;
}

export function parseSpace(buf: ArrayBuffer): Space {
  const h = new Uint32Array(buf, 0, 2), n = h[0], k = h[1];
  let o = 8;
  const x = new Float32Array(buf.slice(o, o + n * 4)); o += n * 4;
  const y = new Float32Array(buf.slice(o, o + n * 4)); o += n * 4;
  const z = new Float32Array(buf.slice(o, o + n * 4)); o += n * 4;
  const hipOf = new Int32Array(buf.slice(o, o + k * 4)); o += k * 4;
  const am = new Int16Array(buf.slice(o, o + n * 2)); o += n * 2;
  const c8 = new Int8Array(buf, o, n);
  const absMag = new Float32Array(n), ci = new Float32Array(n);
  for (let i = 0; i < n; i++) { absMag[i] = am[i] / 100; ci[i] = c8[i] / 50; }
  const byHip = new Map<number, number>(); for (let i = 1; i < k; i++) byHip.set(hipOf[i], i);
  return { n, x, y, z, absMag, ci, byHip, hipOf, extraNames: new Map() };
}

/** Star index for a sky object: the Sun or a listed star. Null for anything else, or a star without a known distance. */
export function indexOf(sp: Space, id: ObjId): number | null {
  if (id === 'sun') return 0;
  if (!id.startsWith('star:')) return null;
  return sp.byHip.get(+id.slice(5)) ?? null;
}
export function idOf(sp: Space, i: number): ObjId | null {
  if (i === 0) return 'sun';
  return i < sp.hipOf.length ? 'star:' + sp.hipOf[i] : null;
}

export type V3 = [number, number, number];
export const posOf = (sp: Space, i: number): V3 => [sp.x[i], sp.y[i], sp.z[i]];
export const len = (v: V3) => Math.hypot(v[0], v[1], v[2]);
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** How bright a star looks from `d` parsecs away (apparent visual magnitude). */
export const apparentMag = (absMag: number, dPc: number) => absMag + 5 * Math.log10(Math.max(dPc, 1e-12)) - 5;

/** Bolometric correction from the surface temperature (Torres 2010, after Flower 1996): the light a star gives off
 *  outside the visible band. Turns a visual magnitude into the star's whole output. */
export function bolometricCorrection(tempK: number): number {
  const lt = Math.log10(tempK);
  const c = lt < 3.7 ? [-0.190537291496456e5, 0.155144866764412e5, -0.421278819301717e4, 0.381476328422343e3]
    : lt < 3.9 ? [-0.370510203809015e5, 0.385672629965804e5, -0.150651486316025e5, 0.261724637119416e4, -0.170623810323864e3]
      : [-0.118115450538963e6, 0.137145973583929e6, -0.636233812100225e5, 0.147412923562646e5, -0.170587278406872e4, 0.788731721804990e2];
  let bc = 0; for (let i = 0; i < c.length; i++) bc += c[i] * lt ** i;
  return bc;
}

export interface StarPhysics {
  tempK: number;
  /** Light output, in Suns. */
  lumSun: number;
  /** Radius, in Suns. */
  radiusSun: number;
  /** True when the radius and temperature are measured values rather than worked out from brightness and colour. */
  measured: boolean;
}
/** Temperature, light output and size of a star. Measured values (facts.json) win; otherwise they follow from the star's
 *  colour and true brightness: temperature from B−V, light output from the absolute magnitude plus the bolometric
 *  correction, and the radius from the Stefan–Boltzmann law (L = 4πR²σT⁴). */
export function physicsOf(sp: Space, i: number, facts: StarFacts | null = null): StarPhysics {
  if (i === 0) return { tempK: 5772, lumSun: 1, radiusSun: 1, measured: true };
  const tempK = facts?.tempK ?? tempFromBv(sp.ci[i]);
  const lumSun = facts?.lumSun ?? 10 ** ((SUN_BOL - (sp.absMag[i] + bolometricCorrection(tempK))) / 2.5);
  const radiusSun = facts?.radiusSun ?? Math.sqrt(lumSun) * (5772 / tempK) ** 2;
  return { tempK, lumSun, radiusSun, measured: !!facts?.radiusSun };
}
export async function physicsFor(sp: Space, i: number): Promise<StarPhysics> {
  const id = idOf(sp, i), f = id && id !== 'sun' ? await starFacts(id).catch(() => null) : null;
  return physicsOf(sp, i, f);
}
export { SUN_ABS };

/** IAU constellation a direction lies in (J2000 equatorial unit vector). Valid from anywhere near the Sun, since the
 *  constellations are directions in the sky. */
export function constellationOf(v: V3): string {
  const n = len(v) || 1, ra = (Math.atan2(v[1], v[0]) * 12 / Math.PI + 24) % 24, dec = Math.asin(v[2] / n) * 180 / Math.PI;
  return constellationAt(ra, dec).symbol;
}

/** The stars nearest to a point (brute force: about a millisecond for the whole map). */
export function nearest(sp: Space, p: V3, count: number): { i: number; d: number }[] {
  const best: { i: number; d: number }[] = [];
  let worst = Infinity;
  for (let i = 0; i < sp.n; i++) {
    const dx = sp.x[i] - p[0], dy = sp.y[i] - p[1], dz = sp.z[i] - p[2], d2 = dx * dx + dy * dy + dz * dz;
    if (best.length >= count && d2 >= worst) continue;
    best.push({ i, d: d2 }); best.sort((a, b) => a.d - b.d); if (best.length > count) best.pop();
    worst = best.length >= count ? best[best.length - 1].d : Infinity;
  }
  return best.map(b => ({ i: b.i, d: Math.sqrt(b.d) }));
}

// ---- the trip ---------------------------------------------------------------------------------------------------
/** Speeds the user can pick for free flight, as multiples of the speed of light. */
export const SPEEDS = [17 / 299792.458, 1, 1e3, 1e6, 1e9] as const;
/** The first speed is a real spacecraft's: Voyager 1, the fastest object leaving the solar system, about 17 km/s. */
/** Where a trip to a star ends: close enough for the star to fill a good part of the view (about 12° across). */
export const arrivalDistance = (radiusSun: number) => Math.max(radiusSun * RSUN_PC * 9.5, 0.02 / AU_PER_PC);
/** Seconds an autopilot trip takes on screen: a few more for each tenfold of distance. */
export const tripSeconds = (dPc: number) => Math.min(22, Math.max(7, 9 + 2.5 * Math.log10(Math.max(dPc * LY_PER_PC, 1e-3))));

/** Distance covered after a part `u` (0…1) of an autopilot trip of `D` parsecs that stops `stop` short of the target.
 *  The first half speeds up tenfold again and again from an Earth-orbit scale, the second half slows down the same way,
 *  so a trip feels the same whether it goes past the Moon or across a thousand light-years. */
export function tripDistance(u: number, D: number, stop: number): number {
  const total = Math.max(D - stop, 0), half = total / 2; if (total <= 0) return 0;
  const a = Math.min(1e-7, half / 10);   // about 0.02 AU: where the speeding up starts
  const e = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
  if (e <= 0.5) return a * Math.pow(half / a, e * 2) - a * (1 - e * 2);
  return total - a * Math.pow(half / a, (1 - e) * 2) + a * (1 - (1 - e) * 2);
}

/** Stars that orbit each other closely enough to share one name in the sky map: which one this is, its partner, and the orbit. */
export const PAIRS: Record<number, { sfx: string; mate: number; years: number; au: number }> = {
  71683: { sfx: 'A', mate: 71681, years: 79.9, au: 23 },   // Alpha Centauri A and B
  71681: { sfx: 'B', mate: 71683, years: 79.9, au: 23 },
};

/** A star's name for the flight: a pair that shares one name gets its A or B. */
export function flightName(sp: Space, cat: Catalog, i: number, lang: string): string {
  const id = idOf(sp, i); if (!id) return extraName(sp, i, lang);
  const base = nameOf(getObj(cat, id), lang), hip = +id.slice(5), pr = PAIRS[hip]; if (!pr || id === 'sun') return base;
  const mate = nameOf(getObj(cat, ('star:' + pr.mate) as ObjId), lang);
  return mate && mate !== base ? base : `${base} ${pr.sfx}`;
}
/** The partner of a star in PAIRS, by its index in the flight data. */
export function pairOf(sp: Space, i: number) { const id = idOf(sp, i); if (!id || id === 'sun') return null; const pr = PAIRS[+id.slice(5)]; return pr ? { ...pr, i: sp.hipOf.indexOf(pr.mate) } : null; }
