// What the 3D close-up of an object needs to know: which picture or model to show, how the body is turned toward us
// right now, where its sunlight comes from, and the few numbers printed under it. No drawing happens here.
import * as A from 'astronomy-engine';
import { BODIES, DEG, mulT, skyMatrix, type Mat3, type Vec3 } from './astro';
import type { StarFacts } from './content';
import type { ObjId } from './types';

/** Objects that have a 3D close-up. */
export const has3d = (id: ObjId | null | undefined): id is ObjId =>
  !!id && (id === 'sun' || id === 'moon' || (id.startsWith('planet:') && id !== 'planet:pluto') || id.startsWith('star:') || id.startsWith('sat:'));

export interface BodySpec {
  kind: 'body'; id: ObjId; tex: string; ring: boolean;
  /** Polar radius as a part of the equatorial one. */
  oblate: number;
  /** Row-major rotation from the body's own axes (x through longitude 0, y the north pole) to the screen's (x right, y up, z toward the viewer). */
  orient: Mat3;
  /** Direction of the Sun from the body, in screen axes. Null for the Sun itself. */
  light: Vec3 | null;
  /** Colour of the thin glow at the edge, or null for an airless body. */
  air: string | null;
  /** Seconds for one turn of the slow spin shown while nobody touches it. 0 keeps it still. */
  spinSec: number;
}
export interface StarSpec { kind: 'star'; id: ObjId; tempK: number; /** Radius in Suns, when known. */ radiusSun: number | null; }
export type SatModel = 'iss' | 'hubble' | 'tiangong' | 'rocket' | 'generic';
export interface SatSpec { kind: 'sat'; id: ObjId; model: SatModel; }
export type Spec3D = BodySpec | StarSpec | SatSpec;

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

const TEX: Record<string, { tex: string; air: string | null; oblate?: number; spin: number }> = {
  sun: { tex: 'sun.jpg', air: null, spin: 240 }, moon: { tex: 'moon.jpg', air: null, spin: 0 },
  'planet:mercury': { tex: 'mercury.jpg', air: null, spin: 200 }, 'planet:venus': { tex: 'venus.jpg', air: '#ffe2b0', spin: -260 },
  'planet:mars': { tex: 'mars.jpg', air: '#ffb48a', spin: 150 }, 'planet:jupiter': { tex: 'jupiter.jpg', air: '#ffd9a8', oblate: 0.935, spin: 110 },
  'planet:saturn': { tex: 'saturn.jpg', air: '#ffe6b8', oblate: 0.902, spin: 120 }, 'planet:uranus': { tex: 'uranus.jpg', air: '#b6f0f2', oblate: 0.977, spin: -150 },
  'planet:neptune': { tex: 'neptune.jpg', air: '#8fb4ff', oblate: 0.983, spin: 150 },
};

/** How a body of the solar system is turned toward us right now. The Moon stands as it does in the sky of the place given,
 *  since that is how the eye sees it. The Sun and the planets have north at the top, as pictures of them always do. */
export function bodySpec(id: ObjId, date: Date, lat: number, lon: number): BodySpec | null {
  const body = BODIES[id], look = TEX[id]; if (!body || !look) return null;
  const t = A.MakeTime(date), g = A.GeoVector(body, t, true), B: Vec3 = [g.x, g.y, g.z], dist = Math.hypot(B[0], B[1], B[2]);
  // The face we see left the body one light-travel time ago.
  const ax = A.RotationAxis(body, t.AddDays(-dist / A.C_AUDAY)), n: Vec3 = [ax.north.x, ax.north.y, ax.north.z], W = ax.spin * DEG;
  // Longitude 0 is `spin` degrees east of the point where the body's equator crosses the sky's equator going north.
  const Q = norm(cross([0, 0, 1], n)), nQ = cross(n, Q), p: Vec3 = [Q[0] * Math.cos(W) + nQ[0] * Math.sin(W), Q[1] * Math.cos(W) + nQ[1] * Math.sin(W), Q[2] * Math.cos(W) + nQ[2] * Math.sin(W)];
  const axes: Vec3[] = [p, n, cross(p, n)];
  // Screen axes: z toward the viewer, y as near to straight up in the local sky as the line of sight allows.
  const zc: Vec3 = norm([-B[0], -B[1], -B[2]]);
  const upOf = (u: Vec3): Vec3 => { const k = dot(u, zc); return [u[0] - zc[0] * k, u[1] - zc[1] * k, u[2] - zc[2] * k]; };
  let up = upOf(id === 'moon' ? mulT(skyMatrix(date, lat, lon), [0, 1, 0]) : [0, 0, 1]); if (Math.hypot(up[0], up[1], up[2]) < 0.05) up = upOf([0, 0, 1]);
  const yc = norm(up), xc = cross(yc, zc), view: Vec3[] = [xc, yc, zc];
  const orient = view.flatMap(v => axes.map(a => dot(v, a))) as unknown as Mat3;
  let light: Vec3 | null = null;
  if (id !== 'sun') { const s = A.GeoVector(A.Body.Sun, t, true), d = norm([s.x - B[0], s.y - B[1], s.z - B[2]]); light = [dot(xc, d), dot(yc, d), dot(zc, d)]; }
  return { kind: 'body', id, tex: look.tex, ring: id === 'planet:saturn', oblate: look.oblate ?? 1, orient, light, air: look.air, spinSec: look.spin };
}

/** Surface temperature from the measured colour (Ballesteros' formula): good to a few hundred degrees. */
export const tempFromBv = (bv: number) => Math.round(4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) / 50) * 50;

/** Radius in Suns: the measured one, or the one that the star's light output and temperature imply. */
export function starRadius(f: StarFacts | null): number | null {
  if (f?.radiusSun) return f.radiusSun;
  if (f?.lumSun && f.tempK) return Math.sqrt(f.lumSun) * (5772 / f.tempK) ** 2;
  return null;
}
export function starSpec(id: ObjId, bv: number | undefined, f: StarFacts | null): StarSpec {
  return { kind: 'star', id, tempK: f?.tempK ?? tempFromBv(bv ?? 0.6), radiusSun: starRadius(f) };
}

export type StarColour = 'blue' | 'white' | 'yellowWhite' | 'yellow' | 'orange' | 'red';
export type StarSize = 'super' | 'bright' | 'giant' | 'sub' | 'dwarf' | 'star';
/** What kind of star it is, in two plain words ("orange giant"). The size comes from the luminosity class in the
 *  spectral type; without one, from the radius. A hot star of ordinary size is just a "star": "white dwarf" means something else. */
export function starType(tempK: number, f: StarFacts | null): { colour: StarColour; size: StarSize } {
  const colour: StarColour = tempK >= 10000 ? 'blue' : tempK >= 7300 ? 'white' : tempK >= 6000 ? 'yellowWhite' : tempK >= 5200 ? 'yellow' : tempK >= 3900 ? 'orange' : 'red';
  const m = f?.spectral?.replace(/^[A-Za-z]\s*\d*(\.\d+)?/, '').match(/I{1,3}V?|IV|V/), cls = m ? m[0] : '', r = starRadius(f);
  let size: StarSize = cls.startsWith('III') ? 'giant' : cls.startsWith('II') ? 'bright' : cls.startsWith('IV') ? 'sub' : cls.startsWith('I') ? 'super' : cls === 'V' ? 'dwarf' : r == null ? 'star' : r > 100 ? 'super' : r > 8 ? 'giant' : 'dwarf';
  if (size === 'dwarf' && tempK >= 6000) size = 'star';
  return { colour, size };
}

const KNOWN: Record<string, SatModel> = { 'sat:25544': 'iss', 'sat:20580': 'hubble', 'sat:48274': 'tiangong', 'sat:53239': 'tiangong', 'sat:54216': 'tiangong' };
export const satSpec = (id: ObjId, rawName: string): SatSpec => ({ kind: 'sat', id, model: KNOWN[id] ?? (/\bR\/B\b|\bDEB\b/.test(rawName) ? 'rocket' : 'generic') });
