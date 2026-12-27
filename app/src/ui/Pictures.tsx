// Pictures of sky objects for cards and lists: a photo where the app has one, a figure drawn from the real
// star positions for a constellation, and a telescope-style portrait (sharp core, diffraction spikes) for a star.
import { useEffect, useId, useMemo, useState } from 'react';
import { assetUrl, getObj, nameOf, type Catalog } from '../core/catalog';
import { bvToRgb } from '../core/astro';
import { useApp } from '../core/store';
import { asterismLines, asterismOf } from '../core/asterisms';
import { dsoForm, globularClass } from '../core/dsoForms';
import type { Layers, ObjId, SkyObj } from '../core/types';

// ---------------------------------------------------------------------------------------------------------------
// photos

export interface PhotoCredit { id: string; file: string; artist: string; license: string; source: string; }
let photoMap: Record<string, string> | null = null, photoP: Promise<Record<string, string>> | null = null, photoRows: Record<string, PhotoCredit> = {};
export function loadPhotos() {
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
/** Every photo's credit, for the page that lists them all. */
export const allPhotoCredits = (): PhotoCredit[] => Object.values(photoRows);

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
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ''), h = hash(seed), form = dsoForm(seed), packing = globularClass(seed);
  const g = useMemo(() => {
    const rnd = seeded(h), gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const field = Array.from({ length: 46 }, () => ({ x: rnd() * 200, y: rnd() * 200, r: 0.3 + rnd() * rnd() * 1.1, o: 0.2 + rnd() * 0.55 }));
    const m = /([\d.]+)\s*x\s*([\d.]+)/.exec(dim ?? ''), flat = m ? Math.max(0.24, Math.min(1, +m[2] / +m[1])) : 0.45 + rnd() * 0.4, angle = Math.round(rnd() * 180);
    const blobs = Array.from({ length: 8 }, (_, i) => ({ x: 100 + gauss() * 56, y: 100 + gauss() * 46, rx: 36 + rnd() * 34, ry: 28 + rnd() * 26, rot: rnd() * 180, tone: i % 3 }));
    // Open clusters: how many stars and how far they scatter follows how rich the cluster is.
    const count = form === 'rich' ? 130 : form === 'double' ? 96 : form === 'sparse' ? 22 : form === 'starCloud' ? 420 : 58, reach = form === 'rich' ? 66 : form === 'starCloud' ? 120 : 76, power = form === 'rich' ? 1.25 : form === 'double' ? 1.5 : form === 'starCloud' ? 0.6 : 0.75;
    const centres = form === 'double' ? [[64, 106], [138, 94]] : [[100, 100]];
    const loose = Array.from({ length: count }, (_, i) => { const a = rnd() * 6.283, c = centres[i % centres.length], d = (form === 'double' ? 3 : 6) + Math.pow(rnd(), power) * (form === 'double' ? 38 : reach);
      return { x: c[0] + Math.cos(a) * d, y: c[1] + Math.sin(a) * d * 0.9, r: (form === 'sparse' ? 0.9 : 0.5) + rnd() * rnd() * (form === 'starCloud' ? 1.3 : form === 'rich' ? 1.9 : 2.3), hot: rnd() < 0.7 }; });
    // Globulars: class 1 is a hard bright knot, class 12 is spread almost evenly.
    const tight = 2.75 - (packing - 1) * 0.14, packed = Array.from({ length: 330 }, () => { const a = rnd() * 6.283, d = Math.pow(rnd(), tight) * (64 + packing * 1.6); return { x: 100 + Math.cos(a) * d, y: 100 + Math.sin(a) * d, r: 0.35 + rnd() * rnd() * 1.25, o: 0.35 + rnd() * 0.6, warm: rnd() < 0.3 }; });
    // Spiral arms as real spirals: each winds outward from the core, or from the ends of the bar.
    const wind = 0.27 + rnd() * 0.08, hand = rnd() < 0.5 ? 1 : -1, r0 = form === 'barred' ? 27 : 11, turns = form === 'barred' ? 4.3 : 5.9;
    const arm = (start: number) => { let d = ''; for (let k = 0; k <= 48; k++) { const th = k / 48 * turns, r = r0 * Math.exp((form === 'barred' ? 0.25 : wind) * th), a = start + hand * th; d += (k ? 'L' : 'M') + (100 + Math.cos(a) * r).toFixed(1) + ' ' + (100 + Math.sin(a) * r).toFixed(1); } return d; };
    const arms = [arm(0), arm(Math.PI)];
    const knots = Array.from({ length: 16 }, (_, i) => { const th = 1.2 + rnd() * (turns - 1.6), r = r0 * Math.exp((form === 'barred' ? 0.25 : wind) * th), a = (i % 2) * Math.PI + hand * th + gauss() * 0.12; return { x: 100 + Math.cos(a) * r, y: 100 + Math.sin(a) * r, pink: rnd() < 0.5, r: 1 + rnd() * 1.4 }; });
    const clumps = Array.from({ length: 7 }, () => ({ x: 100 + gauss() * 46, y: 100 + gauss() * 22, rx: 14 + rnd() * 20, ry: 8 + rnd() * 12, rot: rnd() * 60 - 30, o: 0.35 + rnd() * 0.4 }));
    return { field, flat, angle, blobs, loose, packed, arms, knots, clumps, turn: Math.round(rnd() * 360) };
  }, [h, dim, form, packing]);
  const cloud = kind === 'nebula' || kind === 'supernovaRemnant' || form === 'nebulous', pn = kind === 'planetaryNebula';
  // Colours as long exposures show them: hydrogen glows red-pink, hot young stars light blue dust, old stars are amber.
  const TONES = kind === 'supernovaRemnant' ? ['#ff8a5c', '#5cd0c8', '#ffc08a'] : form === 'reflection' ? ['#6f9cff', '#a8c4ff', '#5a7ce8'] : form === 'dark' ? ['#ff5f6f', '#e04a5a', '#ff7a8a'] : ['#ff5f8f', '#e0507a', '#7f9cff'];
  const gal = kind === 'galaxy' ? form ?? 'spiral' : null, edgeOn = g.flat < 0.36;
  // An ellipse is rounder than a disc seen at the same angle, a lens is a thin smooth disc around a fat bulge.
  const squash = gal === 'elliptical' ? Math.max(0.62, g.flat) : gal === 'lenticular' ? Math.min(0.4, g.flat) : gal === 'irregular' ? 1 : g.flat;
  const blobsOf = () => g.blobs.map((b, i) => <ellipse key={i} cx={b.x} cy={b.y} rx={b.rx} ry={b.ry} transform={`rotate(${b.rot} ${b.x} ${b.y})`} fill={`url(#t${b.tone}${uid})`} />);
  return (
    <svg className="starpic" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`bg${uid}`} cx="50%" cy="50%" r="75%"><stop offset="0" stopColor="#0b1026" /><stop offset="1" stopColor="#02030a" /></radialGradient>
        <radialGradient id={`fd${uid}`}><stop offset="0" stopColor="#fff" stopOpacity="1" /><stop offset="0.55" stopColor="#fff" stopOpacity="0.75" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        {TONES.map((c, i) => <radialGradient key={i} id={`t${i}${uid}`}><stop offset="0" stopColor={c} stopOpacity="1" /><stop offset="0.6" stopColor={c} stopOpacity="0.55" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>)}
        <radialGradient id={`gx${uid}`}><stop offset="0" stopColor="#fff6dc" /><stop offset="0.1" stopColor="#ffe2a8" stopOpacity="0.95" /><stop offset="0.32" stopColor="#b9c6ff" stopOpacity="0.5" /><stop offset="0.7" stopColor="#7f95e6" stopOpacity="0.16" /><stop offset="1" stopColor="#7f95e6" stopOpacity="0" /></radialGradient>
        <radialGradient id={`el${uid}`}><stop offset="0" stopColor="#fff8e6" /><stop offset="0.12" stopColor="#ffe9bd" stopOpacity="0.95" /><stop offset="0.4" stopColor="#f3cf96" stopOpacity="0.45" /><stop offset="0.75" stopColor="#d9b07a" stopOpacity="0.13" /><stop offset="1" stopColor="#d9b07a" stopOpacity="0" /></radialGradient>
        <radialGradient id={`ds${uid}`}><stop offset="0" stopColor="#ffe9bd" stopOpacity="0.85" /><stop offset="0.5" stopColor="#e6d2b0" stopOpacity="0.5" /><stop offset="0.85" stopColor="#c9c0c8" stopOpacity="0.16" /><stop offset="1" stopColor="#c9c0c8" stopOpacity="0" /></radialGradient>
        <radialGradient id={`gb${uid}`}><stop offset="0" stopColor="#fff1cf" stopOpacity="0.9" /><stop offset="0.3" stopColor="#ffdca0" stopOpacity="0.4" /><stop offset="1" stopColor="#ffdca0" stopOpacity="0" /></radialGradient>
        <radialGradient id={`pn${uid}`}><stop offset="0" stopColor="#3fd9c4" stopOpacity="0.12" /><stop offset="0.5" stopColor="#46e0c0" stopOpacity="0.5" /><stop offset="0.74" stopColor="#7af0d2" stopOpacity="0.95" /><stop offset="0.88" stopColor="#ff7a6a" stopOpacity="0.75" /><stop offset="1" stopColor="#ff7a6a" stopOpacity="0" /></radialGradient>
        <radialGradient id={`lb${uid}`}><stop offset="0" stopColor="#8ff5dc" stopOpacity="0.95" /><stop offset="0.55" stopColor="#46d8c0" stopOpacity="0.6" /><stop offset="0.85" stopColor="#ff7a8a" stopOpacity="0.5" /><stop offset="1" stopColor="#ff7a8a" stopOpacity="0" /></radialGradient>
        <radialGradient id={`ey${uid}`}><stop offset="0" stopColor="#d8fff4" stopOpacity="0.95" /><stop offset="0.6" stopColor="#5fe6d2" stopOpacity="0.85" /><stop offset="0.86" stopColor="#7ab8ff" stopOpacity="0.9" /><stop offset="1" stopColor="#7ab8ff" stopOpacity="0" /></radialGradient>
        <radialGradient id={`ha${uid}`}><stop offset="0" stopColor="#59e0a8" stopOpacity="0.32" /><stop offset="0.7" stopColor="#59e0a8" stopOpacity="0.14" /><stop offset="1" stopColor="#59e0a8" stopOpacity="0" /></radialGradient>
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
        {(kind === 'nebula' || form === 'nebulous') && <g mask={`url(#mk${uid})`} opacity={form === 'nebulous' ? 0.2 : 0.3}>{blobsOf()}</g>}
        {cloud && <g mask={`url(#mk${uid})`} opacity={form === 'nebulous' ? 0.6 : 1}><g filter={`url(#cl${uid})`}>
          {kind === 'supernovaRemnant'
            ? <g fill="none" strokeLinecap="round" filter={`url(#sf${uid})`} transform={`rotate(${g.turn} 100 100)`}>
                <ellipse cx="100" cy="100" rx="64" ry="56" stroke={TONES[0]} strokeWidth="9" strokeDasharray="90 34 130 52" />
                <ellipse cx="102" cy="98" rx="55" ry="50" stroke={TONES[1]} strokeWidth="6" strokeDasharray="48 62 96 30" opacity="0.9" />
                <ellipse cx="98" cy="102" rx="71" ry="61" stroke={TONES[2]} strokeWidth="5" strokeDasharray="60 80 40 110" opacity="0.8" />
                <ellipse cx="100" cy="100" rx="40" ry="34" stroke={TONES[0]} strokeWidth="4" strokeDasharray="30 70" opacity="0.5" />
              </g>
            : blobsOf()}
        </g></g>}
        {/* A dark nebula is seen only as a shape cut out of the glow behind it. */}
        {form === 'dark' && <g fill="#04050d" filter={`url(#sf${uid})`} transform={`rotate(${(g.turn % 30) - 15} 100 100)`}>
          <path d="M40 200C52 150 78 150 86 128c4-12 2-24 12-32c9-7 22-3 25 8c2 8-5 12-5 20c0 22 26 26 40 76z" /><ellipse cx="60" cy="182" rx="56" ry="20" /><ellipse cx="150" cy="188" rx="50" ry="16" />
        </g>}
        {cloud && kind !== 'openCluster' && g.loose.slice(0, 9).map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={Math.min(1.8, s.r)} fill="#fff" opacity="0.85" />)}
        {gal && <g transform={`rotate(${g.angle} 100 100)`}>
          {(gal === 'spiral' || gal === 'barred') && <>
            <ellipse cx="100" cy="100" rx="88" ry={88 * squash} fill={`url(#gx${uid})`} />
            {!edgeOn && <g transform={`translate(100 100) scale(1 ${squash}) translate(-100 -100)`}>
              <g fill="none" stroke="#c4d0ff" strokeLinecap="round"><g filter={`url(#sf2${uid})`} opacity="0.5">{g.arms.map((d, i) => <path key={i} d={d} strokeWidth="13" />)}</g><g filter={`url(#sf${uid})`} opacity="0.45">{g.arms.map((d, i) => <path key={i} d={d} strokeWidth="3.5" />)}</g></g>
              {g.knots.map((k, i) => <circle key={i} cx={k.x} cy={k.y} r={k.r} fill={k.pink ? '#ff8fb0' : '#bcd0ff'} opacity="0.85" />)}
              {gal === 'barred' && <rect x="71" y="93" width="58" height="14" rx="7" fill="#ffe9bd" opacity="0.75" filter={`url(#sf${uid})`} />}
            </g>}
            {edgeOn && <ellipse cx="100" cy={100 + 2.5} rx="74" ry="2.6" fill="#05060f" opacity="0.7" filter={`url(#sf${uid})`} />}
            <ellipse cx="100" cy="100" rx="13" ry={Math.max(7, 13 * squash)} fill="#fff6dc" opacity="0.9" filter={`url(#sf${uid})`} />
          </>}
          {gal === 'elliptical' && <><ellipse cx="100" cy="100" rx="84" ry={84 * squash} fill={`url(#el${uid})`} /><ellipse cx="100" cy="100" rx="15" ry={15 * squash} fill="#fff8e6" opacity="0.85" filter={`url(#sf${uid})`} /></>}
          {gal === 'lenticular' && <>
            <ellipse cx="100" cy="100" rx="88" ry={88 * squash} fill={`url(#ds${uid})`} />
            <ellipse cx="100" cy="100" rx="30" ry={Math.max(18, 30 * squash * 1.7)} fill={`url(#el${uid})`} />
            {seed === 'dso:NGC5128' && <path d="M52 96c20 10 40-8 60 2s24 4 36-2" fill="none" stroke="#05060f" strokeWidth="7" strokeLinecap="round" opacity="0.8" filter={`url(#sf${uid})`} />}
            <ellipse cx="100" cy="100" rx="11" ry="9" fill="#fff8e6" opacity="0.9" filter={`url(#sf${uid})`} />
          </>}
          {gal === 'irregular' && <>
            <g filter={`url(#sf2${uid})`}>{g.clumps.map((c, i) => <ellipse key={i} cx={c.x} cy={c.y} rx={c.rx} ry={c.ry} transform={`rotate(${c.rot} ${c.x} ${c.y})`} fill="#b9c8ff" opacity={c.o} />)}</g>
            <rect x="74" y="94" width="50" height="11" rx="5.5" fill="#ffe9bd" opacity="0.6" filter={`url(#sf${uid})`} transform="rotate(-8 100 100)" />
            {g.clumps.map((c, i) => <circle key={i} cx={c.x + c.rx * 0.3} cy={c.y - c.ry * 0.2} r={1.3 + (i % 3) * 0.5} fill={i % 2 ? '#ff8fb0' : '#dbe6ff'} opacity="0.9" />)}
          </>}
        </g>}
        {kind === 'openCluster' && <>
          {form === 'starCloud' && <ellipse cx="100" cy="100" rx="96" ry="60" fill={`url(#gx${uid})`} opacity="0.35" transform={`rotate(${g.angle} 100 100)`} />}
          {g.loose.map((s, i) => <g key={i}>{s.r > 1.7 && <circle cx={s.x} cy={s.y} r={s.r * 3.4} fill={s.hot ? '#9db8ff' : '#ffd9a0'} opacity="0.3" filter={`url(#sf${uid})`} />}<circle cx={s.x} cy={s.y} r={s.r} fill={s.r > 1.2 ? (s.hot ? '#dbe6ff' : '#ffe6c2') : '#fff'} opacity={s.r > 1 ? 1 : 0.8} /></g>)}
        </>}
        {kind === 'globular' && <><circle cx="100" cy="100" r={58 + packing * 1.5} fill={`url(#gb${uid})`} opacity={1.05 - packing * 0.05} />{g.packed.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.warm ? '#ffd9a0' : '#fff'} opacity={s.o} />)}<circle cx="100" cy="100" r={15 - packing * 0.7} fill="#fff6dc" opacity={0.7 - packing * 0.04} filter={`url(#sf2${uid})`} /></>}
        {pn && <g transform={`rotate(${g.turn} 100 100)`}>
          {form === 'bipolar' ? <g filter={`url(#sf${uid})`}><ellipse cx="74" cy="100" rx="34" ry="27" fill={`url(#lb${uid})`} /><ellipse cx="126" cy="100" rx="34" ry="27" fill={`url(#lb${uid})`} /><ellipse cx="100" cy="100" rx="12" ry="30" fill="#ff8a9a" opacity="0.28" /></g>
            : form === 'eye' ? <><circle cx="100" cy="100" r="62" fill={`url(#ha${uid})`} /><g filter={`url(#sf${uid})`}><ellipse cx="100" cy="100" rx="30" ry="22" fill={`url(#ey${uid})`} /><ellipse cx="100" cy="100" rx="22" ry="30" fill={`url(#ey${uid})`} opacity="0.55" /></g></>
            : <ellipse cx="100" cy="100" rx="46" ry={46 * (0.72 + g.flat * 0.28)} fill={`url(#pn${uid})`} filter={`url(#sf${uid})`} />}
          <circle cx="100" cy="100" r="2.2" fill="#fff" />
        </g>}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// constellation figure

interface Geo { project: (ra: number, dec: number) => [number, number] | null; segs: [number, number, number, number][]; stars: { x: number; y: number; mag: number; bv: number; own: boolean }[]; box: [number, number, number, number]; }
const geoCache = new Map<string, Geo | null>();
const DEG = Math.PI / 180;
/** The constellation's lines and the real stars around them, projected flat (north up, east left) in degrees. */
function geometry(cat: Catalog, id: string): Geo | null {
  if (geoCache.has(id)) return geoCache.get(id)!;
  const pat = asterismOf(id), c = pat ? { lines: asterismLines(cat, pat) } : cat.conById.get(id.replace('con:', '')); let geo: Geo | null = null;
  if (c && c.lines.length) {
    // centre: mean direction of all line points
    let vx = 0, vy = 0, vz = 0; for (const l of c.lines) for (let i = 0; i < l.length; i += 2) { const a = l[i] * DEG, d = l[i + 1] * DEG; vx += Math.cos(d) * Math.cos(a); vy += Math.cos(d) * Math.sin(a); vz += Math.sin(d); }
    const n = Math.hypot(vx, vy, vz), r0 = Math.atan2(vy, vx), d0 = Math.asin(vz / n), sd0 = Math.sin(d0), cd0 = Math.cos(d0);
    const P = (ra: number, dec: number): [number, number] | null => { const d = dec * DEG, da = ra * DEG - r0, sd = Math.sin(d), cd = Math.cos(d), cc = sd0 * sd + cd0 * cd * Math.cos(da); if (cc < 0.2) return null; const k = 2 / (1 + cc) / DEG; return [-k * cd * Math.sin(da), -k * (cd0 * sd - sd0 * cd * Math.cos(da))]; };
    const segs: Geo['segs'] = [], verts: [number, number][] = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const l of c.lines) { let prev: [number, number] | null = null; for (let i = 0; i < l.length; i += 2) { const p = P(l[i], l[i + 1]); if (p) { verts.push(p); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); if (prev) segs.push([prev[0], prev[1], p[0], p[1]]); } prev = p; } }
    const span = Math.max(x1 - x0, y1 - y0), m = span * (pat ? 0.35 : 0.9), stars: Geo['stars'] = [];
    for (let i = 0; i < cat.count; i++) { if (cat.mag[i] > 5.6) continue; const p = P(cat.ra[i], cat.dec[i]); if (!p || p[0] < x0 - m || p[0] > x1 + m || p[1] < y0 - m || p[1] > y1 + m) continue;
      stars.push({ x: p[0], y: p[1], mag: cat.mag[i], bv: cat.bv[i], own: verts.some(v => Math.abs(v[0] - p[0]) < 0.35 && Math.abs(v[1] - p[1]) < 0.35) }); }
    geo = { project: P, segs, stars, box: [x0, y0, x1, y1] };
  }
  geoCache.set(id, geo); return geo;
}
/** A constellation drawn from the catalogue: its lines in gold over the real stars, fitted into a w×h picture. */
export function ConFigure({ id, w = 200, h = 200, pad = 0.16, contain = false, preview }: { contain?: boolean; preview?: Layers; id: ObjId; w?: number; h?: number; pad?: number }) {
  const cat = useApp(s => s.catalog), uid = useId().replace(/[^a-zA-Z0-9]/g, ''), geo = cat ? geometry(cat, id) : null;
  if (!geo) return <svg className="conpic" viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><rect width={w} height={h} fill="#070b1e" /></svg>;
  const [x0, y0, x1, y1] = geo.box, k = Math.min(w * (1 - 2 * pad) / Math.max(x1 - x0, 1), h * (1 - 2 * pad) / Math.max(y1 - y0, 1)), ox = w / 2 - (x0 + x1) / 2 * k, oy = h / 2 - (y0 + y1) / 2 * k, u = Math.min(w, h) / 200;
  const X = (v: number) => Math.round((ox + v * k) * 10) / 10, Y = (v: number) => Math.round((oy + v * k) * 10) / 10;
  // Map the same three image anchors as the sky renderer into this small, flat preview.
  const art = preview?.art && cat?.conById.get(id.slice(4))?.art;
  let transform: string | undefined;
  if (art) {
    const basis = ([a, b, c]: number[][]) => new DOMMatrix([b[0]-a[0], b[1]-a[1], c[0]-a[0], c[1]-a[1], a[0], a[1]]);
    const projected = art.a.map(([, , ra, dec]) => geo.project(ra, dec));
    if (projected.every(p => p !== null)) {
      const m = basis(projected.map(([x, y]) => [X(x), Y(y)])).multiply(basis(art.a).inverse());
      if (Number.isFinite(m.a)) transform = `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`;
    }
  }
  const shown = geo.stars.filter(s => { const px = ox + s.x * k, py = oy + s.y * k; return px > -4 && px < w + 4 && py > -4 && py < h + 4; });
  return (
    <svg className="conpic" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio={contain ? 'xMidYMid meet' : 'xMidYMid slice'} aria-hidden="true">
      <defs><radialGradient id={`cb${uid}`} cx="70%" cy="10%" r="110%"><stop offset="0" stopColor="#1b2a5c" /><stop offset="0.6" stopColor="#0b1330" /><stop offset="1" stopColor="#060a1c" /></radialGradient></defs>
      <rect width={w} height={h} fill={`url(#cb${uid})`} />
      {(preview?.gridEq || preview?.gridAlt) && <g stroke="#9ccaff" opacity=".28" fill="none">
        {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${i*45} 0v${h} M0 ${i*45}h${w}`} />)}
      </g>}
      {art && transform && <image href={assetUrl(art.p ?? art.f)} width={art.w} height={art.h} transform={transform} opacity=".66" style={{ mixBlendMode: 'screen' }} />}
      {preview?.labels && <text x={w/2} y={17} textAnchor="middle" fontSize="13" fill="#ffdc93">{nameOf(getObj(cat!, id), useApp.getState().lang)}</text>}
      {shown.filter(s => !s.own).map((s, i) => <circle key={i} cx={X(s.x)} cy={Y(s.y)} r={Math.max(0.5, (5.9 - s.mag) * 0.34) * u} fill="#cfdcff" opacity={0.3 + Math.max(0, 5.6 - s.mag) * 0.09} />)}
      <g visibility={preview && !preview.lines ? 'hidden' : undefined} stroke={id.startsWith('pat:') ? '#BFEBFF' : '#f2c879'} strokeWidth={1.3 * u} strokeLinecap="round" opacity="0.8">{geo.segs.map((s, i) => <line key={i} x1={X(s[0])} y1={Y(s[1])} x2={X(s[2])} y2={Y(s[3])} />)}</g>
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
  if (file && !id.startsWith('star:')) return <img className={id === 'sun' ? 'photo sunphoto' : 'photo'} src={assetUrl('content/' + file)} alt="" loading="lazy" />;
  if (id.startsWith('con:') || id.startsWith('pat:')) return <ConFigure id={id} w={w} h={h} />;
  const dso = cat && id.startsWith('dso:') ? getObj(cat, id) : null;
  if (dso?.dsoKind) return <DsoPortrait kind={dso.dsoKind} seed={id} dim={dso.dim} scale={w / h > 1.6 ? 0.7 : 1} />;
  const o = cat && id.startsWith('star:') ? getObj(cat, id) : null;
  return <StarPortrait bv={o?.bv ?? FALLBACK_BV[id] ?? (id.startsWith('dso:') ? 0.1 : 0.5)} seed={id} scale={w / h > 1.6 ? 0.62 : 1} />;
}
