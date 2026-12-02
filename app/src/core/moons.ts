// Saturn's moon Titan. Its position around Saturn at a set of dates comes from data/moons.json (NASA JPL Horizons);
// between those dates the orbit is followed as a simple two-body orbit, which stays accurate to a tiny fraction of
// Titan's distance from Saturn. (Jupiter's four big moons come straight from the astronomy library.)
import * as A from 'astronomy-engine';
import { assetUrl } from './catalog';
import { DEG, vecToEqu, type Vec3 } from './astro';

/** Rows of [Julian day, x, y, z (AU), vx, vy, vz (AU/day)] relative to Saturn, J2000 equatorial. */
let titan: number[][] = [];
export async function loadMoons(): Promise<boolean> {
  try { const r = await fetch(assetUrl('data/moons.json')); if (!r.ok) return false; const d = await r.json(); titan = (d?.saturn?.titan ?? []).filter((x: number[]) => x.length === 7 && x.every(Number.isFinite)); return titan.length > 0; }
  catch { return false; }
}
const MU_SATURN = 8.4599e-8;   // gravitational parameter of the Saturn system, AU^3/day^2
const stC = (z: number) => Math.abs(z) < 1e-6 ? 0.5 - z / 24 : z > 0 ? (1 - Math.cos(Math.sqrt(z))) / z : (Math.cosh(Math.sqrt(-z)) - 1) / -z;
const stS = (z: number) => Math.abs(z) < 1e-6 ? 1 / 6 - z / 120 : z > 0 ? (Math.sqrt(z) - Math.sin(Math.sqrt(z))) / Math.pow(z, 1.5) : (Math.sinh(Math.sqrt(-z)) - Math.sqrt(-z)) / Math.pow(-z, 1.5);
/** Position after `dt` days of a body that starts at r0 with velocity v0 around a centre of gravitational parameter mu. */
export function keplerStep(r0: Vec3, v0: Vec3, dt: number, mu: number): Vec3 {
  const sm = Math.sqrt(mu), R = Math.hypot(r0[0], r0[1], r0[2]), vr = (r0[0] * v0[0] + r0[1] * v0[1] + r0[2] * v0[2]) / R, alpha = 2 / R - (v0[0] ** 2 + v0[1] ** 2 + v0[2] ** 2) / mu;
  let x = sm * Math.abs(alpha) * dt;
  for (let n = 0; n < 80; n++) { const z = alpha * x * x, C = stC(z), S = stS(z), F = R * vr / sm * x * x * C + (1 - alpha * R) * x * x * x * S + R * x - sm * dt, dF = R * vr / sm * x * (1 - alpha * x * x * S) + (1 - alpha * R) * x * x * C + R, dx = F / dF; x -= dx; if (Math.abs(dx) < 1e-12) break; }
  const z = alpha * x * x, f = 1 - x * x / R * stC(z), g = dt - x * x * x * stS(z) / sm;
  return [f * r0[0] + g * v0[0], f * r0[1] + g * v0[1], f * r0[2] + g * v0[2]];
}
/** Titan relative to Saturn (AU, J2000 equatorial) at a Julian day, or null outside the dates the data covers. */
export function titanOffset(jd: number): Vec3 | null {
  if (!titan.length || jd < titan[0][0] - 70 || jd > titan[titan.length - 1][0] + 70) return null;
  let best = titan[0]; for (const row of titan) if (Math.abs(row[0] - jd) < Math.abs(best[0] - jd)) best = row;
  return keplerStep([best[1], best[2], best[3]], [best[4], best[5], best[6]], jd - best[0], MU_SATURN);
}
export interface PlanetMoon { id: string; ra: number; dec: number; /** Offset from the planet in planet radii: east and north positive. */ east: number; north: number; }
/** Where Titan appears right now, allowing for the time its light takes to reach us. */
export function saturnMoons(date: Date): PlanetMoon[] {
  const t = A.MakeTime(date), s = A.GeoVector(A.Body.Saturn, t, true), dist = Math.hypot(s.x, s.y, s.z), off = titanOffset(date.getTime() / 86400e3 + 2440587.5 - dist / A.C_AUDAY); if (!off) return [];
  const se = vecToEqu([s.x / dist, s.y / dist, s.z / dist]), v: Vec3 = [s.x + off[0], s.y + off[1], s.z + off[2]], n = Math.hypot(v[0], v[1], v[2]), e = vecToEqu([v[0] / n, v[1] / n, v[2] / n]), rad = Math.atan(60268 / (dist * 149597870.7)) / DEG;
  return [{ id: 'titan', ra: e.ra, dec: e.dec, east: (((e.ra - se.ra + 540) % 360) - 180) * Math.cos(se.dec * DEG) / rad, north: (e.dec - se.dec) / rad }];
}
