// Pictures of sky objects for cards and lists: a photo where the app has one, a figure drawn from the real
// star positions for a constellation, and a telescope-style portrait (sharp core, diffraction spikes) for a star.
import { useEffect, useId, useMemo, useState } from 'react';
import { assetUrl, getObj, type Catalog } from '../core/catalog';
import { bvToRgb } from '../core/astro';
import { useApp } from '../core/store';
import type { ObjId, SkyObj } from '../core/types';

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
// deep-sky portrait

type DsoKind = NonNullable<SkyObj['dsoKind']>;
/** A deep-sky object with no photo, drawn as its kind looks through a telescope: a glowing cloud for a nebula, a tilted
 *  disc with a bright heart for a galaxy, a loose handful of stars for an open cluster, a packed ball of them for a
 *  globular, a small ring for a planetary nebula, torn wisps for what a dead star left behind. The shape comes from the
 *  object's id, so each one keeps its own look, and its catalogue size decides how stretched a galaxy is. */
export function DsoPortrait({ kind, seed = 'x', dim, scale = 1 }: { kind: DsoKind; seed?: string; dim?: string; scale?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ''), h = hash(seed);
  const g = useMemo(() => {
    const rnd = seeded(h), gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const field = Array.from({ length: 46 }, () => ({ x: rnd() * 200, y: rnd() * 200, r: 0.3 + rnd() * rnd() * 1.1, o: 0.2 + rnd() * 0.55 }));
    const m = /([\d.]+)\s*x\s*([\d.]+)/.exec(dim ?? ''), flat = m ? Math.max(0.24, Math.min(1, +m[2] / +m[1])) : 0.45 + rnd() * 0.4, angle = Math.round(rnd() * 180);
    const blobs = Array.from({ length: 8 }, (_, i) => ({ x: 100 + gauss() * 56, y: 100 + gauss() * 46, rx: 36 + rnd() * 34, ry: 28 + rnd() * 26, rot: rnd() * 180, tone: i % 3 }));
    const loose = Array.from({ length: 58 }, () => { const a = rnd() * 6.283, d = 6 + Math.pow(rnd(), 0.75) * 76; return { x: 100 + Math.cos(a) * d, y: 100 + Math.sin(a) * d * 0.9, r: 0.5 + rnd() * rnd() * 2.3, hot: rnd() < 0.7 }; });
    const packed = Array.from({ length: 330 }, () => { const a = rnd() * 6.283, d = Math.pow(rnd(), 1.9) * 78; return { x: 100 + Math.cos(a) * d, y: 100 + Math.sin(a) * d, r: 0.35 + rnd() * rnd() * 1.25, o: 0.35 + rnd() * 0.6, warm: rnd() < 0.3 }; });
    return { field, flat, angle, blobs, loose, packed, turn: Math.round(rnd() * 360) };
  }, [h, dim]);
  const cloud = kind === 'nebula' || kind === 'supernovaRemnant', ring = kind === 'planetaryNebula';
  // Colours as long exposures show them: hydrogen glows red-pink, hot young stars light blue dust, old stars are amber.
  const TONES = kind === 'supernovaRemnant' ? ['#ff8a5c', '#5cd0c8', '#ffc08a'] : ['#ff5f8f', '#e0507a', '#7f9cff'];
  return (
    <svg className="starpic" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`bg${uid}`} cx="50%" cy="50%" r="75%"><stop offset="0" stopColor="#0b1026" /><stop offset="1" stopColor="#02030a" /></radialGradient>
        <radialGradient id={`fd${uid}`}><stop offset="0" stopColor="#fff" stopOpacity="1" /><stop offset="0.55" stopColor="#fff" stopOpacity="0.75" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        {TONES.map((c, i) => <radialGradient key={i} id={`t${i}${uid}`}><stop offset="0" stopColor={c} stopOpacity="1" /><stop offset="0.6" stopColor={c} stopOpacity="0.55" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>)}
        <radialGradient id={`gx${uid}`}><stop offset="0" stopColor="#fff6dc" /><stop offset="0.1" stopColor="#ffe2a8" stopOpacity="0.95" /><stop offset="0.32" stopColor="#b9c6ff" stopOpacity="0.5" /><stop offset="0.7" stopColor="#7f95e6" stopOpacity="0.16" /><stop offset="1" stopColor="#7f95e6" stopOpacity="0" /></radialGradient>
        <radialGradient id={`gb${uid}`}><stop offset="0" stopColor="#fff1cf" stopOpacity="0.9" /><stop offset="0.3" stopColor="#ffdca0" stopOpacity="0.4" /><stop offset="1" stopColor="#ffdca0" stopOpacity="0" /></radialGradient>
        <radialGradient id={`pn${uid}`}><stop offset="0" stopColor="#3fd9c4" stopOpacity="0.12" /><stop offset="0.5" stopColor="#46e0c0" stopOpacity="0.5" /><stop offset="0.74" stopColor="#7af0d2" stopOpacity="0.95" /><stop offset="0.88" stopColor="#ff7a6a" stopOpacity="0.75" /><stop offset="1" stopColor="#ff7a6a" stopOpacity="0" /></radialGradient>
        {/* Cloud texture: soft noise eats holes and wisps into the smooth glow. */}
        <filter id={`cl${uid}`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency={kind === 'supernovaRemnant' ? 0.03 : 0.016} numOctaves="4" seed={h % 997} result="n" />
          <feColorMatrix in="n" type="matrix" values={`0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  ${kind === 'supernovaRemnant' ? '3.2 0 0 0 -1.1' : '2.6 0 0 0 -0.5'}`} result="m" />
          <feComposite in="SourceGraphic" in2="m" operator="in" />
        </filter>
        <filter id={`sf${uid}`}><feGaussianBlur stdDeviation="2.2" /></filter>
        <filter id={`sf2${uid}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4.5" /></filter>
        <mask id={`mk${uid}`}><rect width="200" height="200" fill="#000" /><circle cx="100" cy="100" r={92} fill={`url(#fd${uid})`} /></mask>
      </defs>
      <rect width="200" height="200" fill={`url(#bg${uid})`} />
      {g.field.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r={f.r} fill="#dfe8ff" opacity={f.o} />)}
      <g transform={scale === 1 ? undefined : `translate(100 100) scale(${scale}) translate(-100 -100)`}>
        {kind === 'nebula' && <g mask={`url(#mk${uid})`} opacity="0.3">{g.blobs.map((b, i) => <ellipse key={i} cx={b.x} cy={b.y} rx={b.rx} ry={b.ry} transform={`rotate(${b.rot} ${b.x} ${b.y})`} fill={`url(#t${b.tone}${uid})`} />)}</g>}
        {cloud && <g mask={`url(#mk${uid})`}><g filter={`url(#cl${uid})`}>
          {kind === 'supernovaRemnant'
            ? <g fill="none" strokeLinecap="round" filter={`url(#sf${uid})`} transform={`rotate(${g.turn} 100 100)`}>
                <ellipse cx="100" cy="100" rx="64" ry="56" stroke={TONES[0]} strokeWidth="9" strokeDasharray="90 34 130 52" />
                <ellipse cx="102" cy="98" rx="55" ry="50" stroke={TONES[1]} strokeWidth="6" strokeDasharray="48 62 96 30" opacity="0.9" />
                <ellipse cx="98" cy="102" rx="71" ry="61" stroke={TONES[2]} strokeWidth="5" strokeDasharray="60 80 40 110" opacity="0.8" />
                <ellipse cx="100" cy="100" rx="40" ry="34" stroke={TONES[0]} strokeWidth="4" strokeDasharray="30 70" opacity="0.5" />
              </g>
            : g.blobs.map((b, i) => <ellipse key={i} cx={b.x} cy={b.y} rx={b.rx} ry={b.ry} transform={`rotate(${b.rot} ${b.x} ${b.y})`} fill={`url(#t${b.tone}${uid})`} />)}
        </g></g>}
        {cloud && g.loose.slice(0, 9).map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={Math.min(1.8, s.r)} fill="#fff" opacity="0.85" />)}
        {kind === 'galaxy' && <g transform={`rotate(${g.angle} 100 100)`}>
          <ellipse cx="100" cy="100" rx="88" ry={88 * g.flat} fill={`url(#gx${uid})`} />
          {g.flat > 0.42 && !/^dso:(LMC|SMC)$/.test(seed) && <g fill="none" stroke="#c9d4ff" strokeLinecap="round" opacity="0.26" filter={`url(#sf2${uid})`} transform={`translate(100 100) scale(1 ${g.flat}) translate(-100 -100)`}>
            <path d="M100 100c18-22 52-18 60 12s-18 58-52 56" strokeWidth="11" /><path d="M100 100c-18 22-52 18-60-12s18-58 52-56" strokeWidth="11" />
          </g>}
          <ellipse cx="100" cy="100" rx="13" ry={Math.max(7, 13 * g.flat)} fill="#fff6dc" opacity="0.9" filter={`url(#sf${uid})`} />
        </g>}
        {kind === 'openCluster' && g.loose.map((s, i) => <g key={i}>{s.r > 1.7 && <circle cx={s.x} cy={s.y} r={s.r * 3.4} fill={s.hot ? '#9db8ff' : '#ffd9a0'} opacity="0.3" filter={`url(#sf${uid})`} />}<circle cx={s.x} cy={s.y} r={s.r} fill={s.r > 1.2 ? (s.hot ? '#dbe6ff' : '#ffe6c2') : '#fff'} opacity={s.r > 1 ? 1 : 0.8} /></g>)}
        {kind === 'globular' && <><circle cx="100" cy="100" r="70" fill={`url(#gb${uid})`} />{g.packed.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.warm ? '#ffd9a0' : '#fff'} opacity={s.o} />)}<circle cx="100" cy="100" r="16" fill="#fff6dc" opacity="0.55" filter={`url(#sf${uid})`} /></>}
        {ring && <g transform={`rotate(${g.turn} 100 100)`}><ellipse cx="100" cy="100" rx="46" ry={46 * (0.72 + g.flat * 0.28)} fill={`url(#pn${uid})`} filter={`url(#sf${uid})`} /><circle cx="100" cy="100" r="2.2" fill="#fff" /></g>}
      </g>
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
  const dso = cat && id.startsWith('dso:') ? getObj(cat, id) : null;
  if (dso?.dsoKind) return <DsoPortrait kind={dso.dsoKind} seed={id} dim={dso.dim} scale={w / h > 1.6 ? 0.7 : 1} />;
  const o = cat && id.startsWith('star:') ? getObj(cat, id) : null;
  return <StarPortrait bv={o?.bv ?? FALLBACK_BV[id] ?? (id.startsWith('dso:') ? 0.1 : 0.5)} seed={id} scale={w / h > 1.6 ? 0.62 : 1} />;
}
