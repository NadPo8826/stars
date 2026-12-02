// Comets and asteroids. Their orbits come from data/smallbodies.json (Minor Planet Center and NASA JPL, refreshed
// daily by the deploy workflow) and are followed on the device as simple two-body orbits around the Sun, which is
// accurate to a small fraction of a degree for months either side of the data's date.
import * as A from 'astronomy-engine';
import { assetUrl } from './catalog';
import { vecToEqu, type Vec3 } from './astro';
import type { ObjId } from './types';

export interface SmallBody { id: ObjId; name: string; short?: string; /** perihelion: Julian day, distance (AU) */ tp: number; q: number; e: number; peri: number; node: number; i: number; H: number; /** comet brightening slope */ k?: number; /** asteroid phase slope */ G?: number; }
export interface SmallNow { id: ObjId; name: string; comet: boolean; /** J2000 direction from Earth, and the same for a point a little further from the Sun (for a comet's tail). */ dir: Vec3; tail: Vec3; ra: number; dec: number; mag: number; sunAu: number; earthAu: number; }

let all: SmallBody[] = [], stamp = 0;
export async function loadSmallBodies(): Promise<boolean> {
  try {
    const r = await fetch(assetUrl('data/smallbodies.json')); if (!r.ok) return false;
    const d = await r.json() as { comets?: SmallBody[]; asteroids?: SmallBody[] };
    all = [...(d.comets ?? []), ...(d.asteroids ?? [])].filter(o => [o.tp, o.q, o.e, o.peri, o.node, o.i, o.H].every(Number.isFinite)); stamp++; cache = null;
    return all.length > 0;
  } catch { return false; }
}
export const smallCount = () => all.length;
export const smallBody = (id: ObjId) => all.find(o => o.id === id) ?? null;
export const isSmallBody = (id: ObjId) => id.startsWith('comet:') || id.startsWith('ast:');
/** Display name: "Vesta", "2P/Encke", "C/2025 Y1 (ATLAS)". */
export const smallName = (o: SmallBody) => o.short ?? o.name;

const K = 0.01720209895, EPS = 23.4392911 * Math.PI / 180, CE = Math.cos(EPS), SE = Math.sin(EPS), D2R = Math.PI / 180;
const stC = (z: number) => Math.abs(z) < 1e-6 ? 0.5 - z / 24 : z > 0 ? (1 - Math.cos(Math.sqrt(z))) / z : (Math.cosh(Math.sqrt(-z)) - 1) / -z;
const stS = (z: number) => Math.abs(z) < 1e-6 ? 1 / 6 - z / 120 : z > 0 ? (Math.sqrt(z) - Math.sin(Math.sqrt(z))) / Math.pow(z, 1.5) : (Math.sinh(Math.sqrt(-z)) - Math.sqrt(-z)) / Math.pow(-z, 1.5);
/** Position relative to the Sun (J2000 equatorial, AU) at a Julian day: Kepler's equation in universal variables,
 *  started at perihelion, which works the same for ellipses, parabolas and hyperbolas. */
export function helio(o: SmallBody, jd: number): Vec3 {
  const alpha = (1 - o.e) / o.q; let dt = jd - o.tp;
  if (alpha > 1e-9) { const P = 2 * Math.PI / (K * Math.pow(alpha, 1.5)); dt = ((dt % P) + P + P / 2) % P - P / 2; }
  let x = alpha > 1e-9 ? K * dt * alpha : K * dt / o.q;
  for (let n = 0; n < 60; n++) { const z = alpha * x * x, F = o.e * x * x * x * stS(z) + o.q * x - K * dt, dF = o.e * x * x * stC(z) + o.q, dx = F / dF; x -= dx; if (Math.abs(dx) < 1e-11) break; }
  const z = alpha * x * x, px = (1 - x * x / o.q * stC(z)) * o.q, py = (dt - x * x * x * stS(z) / K) * K * Math.sqrt((1 + o.e) / o.q);
  const cw = Math.cos(o.peri * D2R), sw = Math.sin(o.peri * D2R), cn = Math.cos(o.node * D2R), sn = Math.sin(o.node * D2R), ci = Math.cos(o.i * D2R), si = Math.sin(o.i * D2R);
  const xe = (cn * cw - sn * sw * ci) * px + (-cn * sw - sn * cw * ci) * py, ye = (sn * cw + cn * sw * ci) * px + (-sn * sw + cn * cw * ci) * py, ze = sw * si * px + cw * si * py;
  return [xe, ye * CE - ze * SE, ye * SE + ze * CE];
}
const jdOf = (d: Date) => d.getTime() / 86400e3 + 2440587.5, unit = (v: Vec3): Vec3 => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };

/** Where a body is in the sky at a moment, how far, and how bright it should be. */
export function smallAt(o: SmallBody, date: Date): SmallNow {
  const e = A.HelioVector(A.Body.Earth, A.MakeTime(date)), h = helio(o, jdOf(date)), g: Vec3 = [h[0] - e.x, h[1] - e.y, h[2] - e.z];
  const r = Math.hypot(h[0], h[1], h[2]), d = Math.hypot(g[0], g[1], g[2]), comet = o.id.startsWith('comet:'), dir = unit(g), eq = vecToEqu(dir);
  let mag: number;
  if (comet) mag = o.H + 5 * Math.log10(d) + 2.5 * (o.k ?? 4) * Math.log10(r);
  else { const cosB = (h[0] * g[0] + h[1] * g[1] + h[2] * g[2]) / (r * d), tb = Math.tan(Math.acos(Math.max(-1, Math.min(1, cosB))) / 2), G = o.G ?? 0.15;
    mag = o.H + 5 * Math.log10(r * d) - 2.5 * Math.log10(Math.max(1e-6, (1 - G) * Math.exp(-3.33 * Math.pow(tb, 0.63)) + G * Math.exp(-1.87 * Math.pow(tb, 1.22)))); }
  const far: Vec3 = [g[0] + h[0] / r * 0.05 * d, g[1] + h[1] / r * 0.05 * d, g[2] + h[2] / r * 0.05 * d];
  return { id: o.id, name: smallName(o), comet, dir, tail: unit(far), ra: eq.ra, dec: eq.dec, mag, sunAu: r, earthAu: d };
}
let cache: { key: string; list: SmallNow[] } | null = null;
/** Every known comet and asteroid right now (recomputed at most every five minutes of sky time). */
export function smallBodiesNow(date: Date): SmallNow[] {
  const key = `${stamp}|${Math.floor(date.getTime() / 300e3)}`; if (cache?.key === key) return cache.list;
  const list = all.map(o => { try { return smallAt(o, date); } catch { return null; } }).filter((x): x is SmallNow => !!x && Number.isFinite(x.mag));
  cache = { key, list }; return list;
}
export function smallInfo(id: ObjId, date: Date): SmallNow | null { const o = smallBody(id); if (!o) return null; try { return smallAt(o, date); } catch { return null; } }
/** Date of closest approach to the Sun. */
export const perihelionDate = (o: SmallBody) => new Date((o.tp - 2440587.5) * 86400e3);
