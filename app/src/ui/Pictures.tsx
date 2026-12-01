// Pictures of sky objects for cards and lists: a photo where the app has one, a figure drawn from the real
// star positions for a constellation, and a telescope-style portrait (sharp core, diffraction spikes) for a star.
import { useEffect, useId, useMemo, useState } from 'react';
import { assetUrl, getObj, type Catalog } from '../core/catalog';
import { bvToRgb } from '../core/astro';
import { useApp } from '../core/store';
import type { ObjId } from '../core/types';

// ---------------------------------------------------------------------------------------------------------------
// photos

export interface PhotoCredit { id: string; file: string; artist: string; license: string; source: string; }
let photoMap: Record<string, string> | null = null, photoP: Promise<Record<string, string>> | null = null, photoRows: Record<string, PhotoCredit> = {};
function loadPhotos() {
  photoP ??= fetch(assetUrl('content/credits.json')).then(r => r.ok ? r.json() : []).then((rows: PhotoCredit[]) => { photoRows = Object.fromEntries(rows.map(r => [r.id, r])); return (photoMap = Object.fromEntries(rows.map(r => [r.id, r.file]))); }, () => (photoMap = {}));
  return photoP;
}
/** Object id → photo file, once the list has been read (empty before that). */
export function usePhotos(): Record<string, string> {
  const [, bump] = useState(0);
  useEffect(() => { if (!photoMap) void loadPhotos().then(() => bump(n => n + 1)); }, []);
  return photoMap ?? {};
}

/** Who made an object's photo, once the list has been read. */
export const photoCredit = (id: string): PhotoCredit | null => photoRows[id] ?? null;

// ---------------------------------------------------------------------------------------------------------------
// star portrait

const rgb = (bv: number, k = 1) => { const [r, g, b] = bvToRgb(bv); return `rgb(${Math.round(r * 255 * k)},${Math.round(g * 255 * k)},${Math.round(b * 255 * k)})`; };
function seeded(seed: number) { let s = seed % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const hash = (s: string) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

/** A star as a telescope shows it: a small sharp core, a tight coloured glow and four diffraction spikes, with
 *  faint field stars around. `bv` is the measured colour index, so the tint is the star's real colour. */
export function StarPortrait({ bv, seed = 'x', scale = 1 }: { bv: number; seed?: string; scale?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ''), col = rgb(bv), deep = rgb(bv, 0.55);
  const field = useMemo(() => { const rnd = seeded(hash(seed)); return Array.from({ length: 34 }, () => ({ x: rnd() * 200, y: rnd() * 200, r: 0.35 + rnd() * rnd() * 1.3, o: 0.25 + rnd() * 0.6 })).filter(f => Math.hypot(f.x - 100, f.y - 100) > 34); }, [seed]);
  const L = 84 * scale, T = 1.5 * scale, D = 34 * scale;
  return (
    <svg className="starpic" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`bg${uid}`} cx="50%" cy="50%" r="75%"><stop offset="0" stopColor="#0b1026" /><stop offset="1" stopColor="#02030a" /></radialGradient>
        <radialGradient id={`gl${uid}`}><stop offset="0" stopColor={col} stopOpacity="0.95" /><stop offset="0.18" stopColor={col} stopOpacity="0.5" /><stop offset="0.45" stopColor={deep} stopOpacity="0.14" /><stop offset="1" stopColor={deep} stopOpacity="0" /></radialGradient>
        <radialGradient id={`co${uid}`}><stop offset="0" stopColor="#fff" /><stop offset="0.62" stopColor="#fff" /><stop offset="1" stopColor={col} /></radialGradient>
        <radialGradient id={`sp${uid}`}><stop offset="0" stopColor="#fff" stopOpacity="0.95" /><stop offset="0.35" stopColor={col} stopOpacity="0.6" /><stop offset="1" stopColor={col} stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="200" height="200" fill={`url(#bg${uid})`} />
      {field.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r={f.r} fill="#dfe8ff" opacity={f.o} />)}
      <circle cx="100" cy="100" r={46 * scale} fill={`url(#gl${uid})`} />
      <g fill={`url(#sp${uid})`}>
        <polygon points={`${100 - L},100 100,${100 - T} ${100 + L},100 100,${100 + T}`} />
        <polygon points={`100,${100 - L} ${100 + T},100 100,${100 + L} ${100 - T},100`} />
        <g opacity="0.55" transform="rotate(45 100 100)">
          <polygon points={`${100 - D},100 100,${100 - T * 0.7} ${100 + D},100 100,${100 + T * 0.7}`} />
          <polygon points={`100,${100 - D} ${100 + T * 0.7},100 100,${100 + D} ${100 - T * 0.7},100`} />
        </g>
      </g>
      <circle cx="100" cy="100" r={7.5 * scale} fill={`url(#co${uid})`} />
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// constellation figure

interface Geo { segs: [number, number, number, number][]; stars: { x: number; y: number; mag: number; bv: number; own: boolean }[]; box: [number, number, number, number]; }
const geoCache = new Map<string, Geo | null>();
const DEG = Math.PI / 180;
/** The constellation's lines and the real stars around them, projected flat (north up, east left) in degrees. */
function geometry(cat: Catalog, abbr: string): Geo | null {
  if (geoCache.has(abbr)) return geoCache.get(abbr)!;
  const c = cat.conById.get(abbr); let geo: Geo | null = null;
  if (c && c.lines.length) {
    // centre: mean direction of all line points
    let vx = 0, vy = 0, vz = 0; for (const l of c.lines) for (let i = 0; i < l.length; i += 2) { const a = l[i] * DEG, d = l[i + 1] * DEG; vx += Math.cos(d) * Math.cos(a); vy += Math.cos(d) * Math.sin(a); vz += Math.sin(d); }
    const n = Math.hypot(vx, vy, vz), r0 = Math.atan2(vy, vx), d0 = Math.asin(vz / n), sd0 = Math.sin(d0), cd0 = Math.cos(d0);
    const P = (ra: number, dec: number): [number, number] | null => { const d = dec * DEG, da = ra * DEG - r0, sd = Math.sin(d), cd = Math.cos(d), cc = sd0 * sd + cd0 * cd * Math.cos(da); if (cc < 0.2) return null; const k = 2 / (1 + cc) / DEG; return [-k * cd * Math.sin(da), -k * (cd0 * sd - sd0 * cd * Math.cos(da))]; };
    const segs: Geo['segs'] = [], verts: [number, number][] = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const l of c.lines) { let prev: [number, number] | null = null; for (let i = 0; i < l.length; i += 2) { const p = P(l[i], l[i + 1]); if (p) { verts.push(p); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); if (prev) segs.push([prev[0], prev[1], p[0], p[1]]); } prev = p; } }
    const span = Math.max(x1 - x0, y1 - y0), m = span * 0.9, stars: Geo['stars'] = [];
    for (let i = 0; i < cat.count; i++) { if (cat.mag[i] > 5.6) continue; const p = P(cat.ra[i], cat.dec[i]); if (!p || p[0] < x0 - m || p[0] > x1 + m || p[1] < y0 - m || p[1] > y1 + m) continue;
      stars.push({ x: p[0], y: p[1], mag: cat.mag[i], bv: cat.bv[i], own: verts.some(v => Math.abs(v[0] - p[0]) < 0.35 && Math.abs(v[1] - p[1]) < 0.35) }); }
    geo = { segs, stars, box: [x0, y0, x1, y1] };
  }
  geoCache.set(abbr, geo); return geo;
}
/** A constellation drawn from the catalogue: its lines in gold over the real stars, fitted into a w×h picture. */
export function ConFigure({ id, w = 200, h = 200, pad = 0.16 }: { id: ObjId; w?: number; h?: number; pad?: number }) {
  const cat = useApp(s => s.catalog), uid = useId().replace(/[^a-zA-Z0-9]/g, ''), geo = cat ? geometry(cat, id.replace('con:', '')) : null;
  if (!geo) return <svg className="conpic" viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><rect width={w} height={h} fill="#070b1e" /></svg>;
  const [x0, y0, x1, y1] = geo.box, k = Math.min(w * (1 - 2 * pad) / Math.max(x1 - x0, 1), h * (1 - 2 * pad) / Math.max(y1 - y0, 1)), ox = w / 2 - (x0 + x1) / 2 * k, oy = h / 2 - (y0 + y1) / 2 * k, u = Math.min(w, h) / 200;
  const X = (v: number) => Math.round((ox + v * k) * 10) / 10, Y = (v: number) => Math.round((oy + v * k) * 10) / 10;
  const shown = geo.stars.filter(s => { const px = ox + s.x * k, py = oy + s.y * k; return px > -4 && px < w + 4 && py > -4 && py < h + 4; });
  return (
    <svg className="conpic" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><radialGradient id={`cb${uid}`} cx="70%" cy="10%" r="110%"><stop offset="0" stopColor="#1b2a5c" /><stop offset="0.6" stopColor="#0b1330" /><stop offset="1" stopColor="#060a1c" /></radialGradient></defs>
      <rect width={w} height={h} fill={`url(#cb${uid})`} />
      {shown.filter(s => !s.own).map((s, i) => <circle key={i} cx={X(s.x)} cy={Y(s.y)} r={Math.max(0.5, (5.9 - s.mag) * 0.34) * u} fill="#cfdcff" opacity={0.3 + Math.max(0, 5.6 - s.mag) * 0.09} />)}
      <g stroke="#f2c879" strokeWidth={1.3 * u} strokeLinecap="round" opacity="0.8">{geo.segs.map((s, i) => <line key={i} x1={X(s[0])} y1={Y(s[1])} x2={X(s[2])} y2={Y(s[3])} />)}</g>
      {shown.filter(s => s.own).map((s, i) => { const r = Math.max(1.3, (6 - s.mag) * 0.78) * u; return <g key={i}>{s.mag < 2.6 && <circle cx={X(s.x)} cy={Y(s.y)} r={r * 2.6} fill={rgb(s.bv)} opacity="0.22" />}<circle cx={X(s.x)} cy={Y(s.y)} r={r} fill={s.mag < 3 ? rgb(s.bv) : '#fff'} /></g>; })}
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------------------------

const FALLBACK_BV: Record<string, number> = { sun: 0.65, moon: 0.5, 'planet:mars': 1.4, 'planet:jupiter': 0.8, 'planet:saturn': 0.9, 'planet:venus': 0.6, 'planet:mercury': 0.7, 'planet:uranus': 0.1, 'planet:neptune': -0.1 };
/** The best picture the app has for an object: photo, constellation figure or star portrait. Fills its container. */
export function ObjPicture({ id, w = 200, h = 200 }: { id: ObjId; w?: number; h?: number }) {
  const photos = usePhotos(), cat = useApp(s => s.catalog), file = photos[id];
  // Stars keep their portrait in cards: the few star photos in the content pack are charts and wide fields.
  if (file && !id.startsWith('star:')) return <img className="photo" src={assetUrl('content/' + file)} alt="" loading="lazy" />;
  if (id.startsWith('con:')) return <ConFigure id={id} w={w} h={h} />;
  const o = cat && id.startsWith('star:') ? getObj(cat, id) : null;
  return <StarPortrait bv={o?.bv ?? FALLBACK_BV[id] ?? (id.startsWith('dso:') ? 0.1 : 0.5)} seed={id} scale={w / h > 1.6 ? 0.62 : 1} />;
}
