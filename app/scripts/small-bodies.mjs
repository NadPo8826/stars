// Fetches current orbits of comets (Minor Planet Center) and the brightest asteroids (NASA JPL) and writes
// public/data/smallbodies.json. Run by the deploy workflow every day; the committed copy is the fallback.
//   node scripts/small-bodies.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as A from 'astronomy-engine';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/data/smallbodies.json');
const UA = { 'User-Agent': 'StarloomApp/0.1 (content build script)' };
// fetch first; curl as a fallback, because it honours proxy settings that Node's fetch ignores
const get = async url => { try { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(`${r.status} ${url}`); return await r.text(); }
  catch { return execFileSync('curl', ['-fsS', '--max-time', '90', '-A', UA['User-Agent'], url], { encoding: 'utf8', maxBuffer: 64e6 }); } };
const K = 0.01720209895, EPS = 23.4392911 * Math.PI / 180, D2R = Math.PI / 180;

/** Heliocentric distance and geocentric distance of a body on a (q, e, tp) orbit at Julian day jd: enough to predict brightness. */
function distances(o, jd) {
  // universal-variable Kepler from perihelion
  const mu = K * K, alpha = (1 - o.e) / o.q; let dt = jd - o.tp;
  if (alpha > 1e-9) { const P = 2 * Math.PI / (K * Math.pow(alpha, 1.5)); dt = ((dt % P) + P + P / 2) % P - P / 2; }
  const C = z => Math.abs(z) < 1e-6 ? 0.5 - z / 24 : z > 0 ? (1 - Math.cos(Math.sqrt(z))) / z : (Math.cosh(Math.sqrt(-z)) - 1) / -z;
  const S = z => Math.abs(z) < 1e-6 ? 1 / 6 - z / 120 : z > 0 ? (Math.sqrt(z) - Math.sin(Math.sqrt(z))) / Math.pow(z, 1.5) : (Math.sinh(Math.sqrt(-z)) - Math.sqrt(-z)) / Math.pow(-z, 1.5);
  let x = K * dt / o.q; if (alpha > 1e-9) x = K * dt * alpha;
  for (let i = 0; i < 60; i++) { const z = alpha * x * x, F = o.e * x * x * x * S(z) + o.q * x - K * dt, dF = o.e * x * x * C(z) + o.q, dx = F / dF; x -= dx; if (Math.abs(dx) < 1e-10) break; }
  const z = alpha * x * x, f = 1 - x * x / o.q * C(z), g = dt - x * x * x * S(z) / K, px = f * o.q, py = g * Math.sqrt(mu * (1 + o.e) / o.q);
  const cw = Math.cos(o.peri * D2R), sw = Math.sin(o.peri * D2R), cn = Math.cos(o.node * D2R), sn = Math.sin(o.node * D2R), ci = Math.cos(o.i * D2R), si = Math.sin(o.i * D2R);
  const xe = (cn * cw - sn * sw * ci) * px + (-cn * sw - sn * cw * ci) * py, ye = (sn * cw + cn * sw * ci) * px + (-sn * sw + cn * cw * ci) * py, ze = sw * si * px + cw * si * py;
  const X = xe, Y = ye * Math.cos(EPS) - ze * Math.sin(EPS), Z = ye * Math.sin(EPS) + ze * Math.cos(EPS);
  const e = A.HelioVector(A.Body.Earth, A.MakeTime(new Date((jd - 2440587.5) * 86400e3)));
  return { r: Math.hypot(X, Y, Z), delta: Math.hypot(X - e.x, Y - e.y, Z - e.z) };
}
const jdOf = (y, m, d) => Date.UTC(y, m - 1, 1) / 86400e3 + 2440587.5 + (d - 1);

const now = Date.now() / 86400e3 + 2440587.5, out = { at: new Date().toISOString(), comets: [], asteroids: [] };

// ---- comets: MPC "Soft00Cmt" fixed-column list of observable comets
try {
  const txt = await get('https://www.minorplanetcenter.net/iau/Ephemerides/Comets/Soft00Cmt.txt');
  for (const line of txt.split('\n')) {
    if (line.length < 110) continue;
    const num = (s, a, b) => parseFloat(line.slice(a, b)), name = line.slice(102, 158).trim();
    const o = { tp: jdOf(+line.slice(14, 18), +line.slice(19, 21), num(0, 22, 29)), q: num(0, 30, 39), e: num(0, 41, 49), peri: num(0, 51, 59), node: num(0, 61, 69), i: num(0, 71, 79), H: num(0, 91, 95), k: num(0, 96, 100) };
    if (![o.tp, o.q, o.e, o.peri, o.node, o.i].every(Number.isFinite) || !name) continue;
    if (!Number.isFinite(o.H)) continue; if (!Number.isFinite(o.k)) o.k = 4;
    // forecast: brightest it gets from a month ago to nine months ahead
    let best = 99; for (let d = -30; d <= 270; d += 10) { const { r, delta } = distances(o, now + d); best = Math.min(best, o.H + 5 * Math.log10(delta) + 2.5 * o.k * Math.log10(r)); }
    if (best > 13) continue;
    const id = 'comet:' + name.replace(/\s*\(.*$/, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    out.comets.push({ id, name, ...o, best: Math.round(best * 10) / 10 });
  }
  out.comets.sort((a, b) => a.best - b.best); out.comets = out.comets.slice(0, 60);
} catch (e) { console.error('comets:', e.message); }

// ---- asteroids: the intrinsically brightest ones inside Jupiter's orbit, from JPL's small-body database
try {
  const q = new URLSearchParams({ fields: 'pdes,name,epoch,e,a,i,om,w,ma,n,H,G', 'sb-kind': 'a', 'full-prec': 'true', 'sb-cdata': JSON.stringify({ AND: ['H|LT|7.9', 'a|LT|5.5'] }) });
  const d = JSON.parse(await get('https://ssd-api.jpl.nasa.gov/sbdb_query.api?' + q));
  for (const r of d.data) {
    const [pdes, name, epoch, e, a, i, om, w, ma, n, H, G] = r; if (!name) continue;
    const E = +e, AA = +a, M = ((+ma + 180) % 360 + 360) % 360 - 180;
    out.asteroids.push({ id: 'ast:' + pdes, name: `${pdes} ${name}`, short: name, tp: +epoch - M / +n, q: AA * (1 - E), e: E, peri: +w, node: +om, i: +i, H: +H, G: G == null ? 0.15 : +G });
  }
  out.asteroids.sort((a, b) => a.H - b.H); out.asteroids = out.asteroids.slice(0, 60);
} catch (e) { console.error('asteroids:', e.message); }

if (!out.comets.length && !out.asteroids.length) { console.error('nothing fetched; keeping the existing file'); process.exit(0); }
// keep whichever half failed from the previous file
try { const prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); if (!out.comets.length) out.comets = prev.comets ?? []; if (!out.asteroids.length) out.asteroids = prev.asteroids ?? []; } catch { /* first run */ }
const r6 = v => Math.round(v * 1e6) / 1e6;
for (const o of [...out.comets, ...out.asteroids]) for (const k of ['tp', 'q', 'e', 'peri', 'node', 'i']) o[k] = k === 'tp' ? Math.round(o[k] * 1e5) / 1e5 : r6(o[k]);
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`comets ${out.comets.length} (brightest: ${out.comets.slice(0, 5).map(c => `${c.name} ${c.best}`).join('; ')}), asteroids ${out.asteroids.length}`);
