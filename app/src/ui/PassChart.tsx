// A drawing of one satellite pass as it will look from here: a calm wide view of the sky as you face the pass, with the
// path as one thin arc, the time at each minute along it, how high it gets, and the few bright things that stand near it.
// The view is the one a wide lens gives (stereographic, centred on the horizon), so the horizon stays a straight line
// and the path keeps the round shape it has in the real sky.
import { useMemo } from 'react';
import { altAzOf, bodyStates, equToVec, mul, skyMatrix } from '../core/astro';
import { getObj, nameOf } from '../core/catalog';
import { withFeature } from '../core/entitlements';
import { compassName, fmtNum, fmtTime, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { satInfo, type FullPass } from '../core/satellites';
import { useApp } from '../core/store';
import { jumpTo } from './ComingUp';
import { Icon } from './icons';

const W = 340, H = 236, X0 = W / 2, Y0 = 202 /* horizon */, TOP = 30, HALF = W / 2 - 12, STEP = 10e3, MIN = 60e3, RAD = Math.PI / 180;
const PLANETS: Record<string, string> = { 'planet:mercury': '#d8c8b0', 'planet:venus': '#fff4c8', 'planet:mars': '#ff8f66', 'planet:jupiter': '#f4dcae', 'planet:saturn': '#ead08c' };
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

interface Pt { u: number; alt: number; az: number; lit: boolean; x: number; y: number; on: boolean; }
interface Label { x: number; y: number; text: string; cls: string; }

function build(p: FullPass, lat: number, lon: number, lang: string) {
  const at = (u: number) => satInfo(p.id, new Date(u), lat, lon), s0 = p.start.getTime(), s1 = p.end.getTime();
  // The whole trip from horizon to horizon, of which the listed pass is the part that can be seen.
  let a = s0, b = s1;
  for (let i = 0; i < 90 && (at(a - STEP)?.alt ?? -9) > 0; i++) a -= STEP;
  for (let i = 0; i < 90 && (at(b + STEP)?.alt ?? -9) > 0; i++) b += STEP;
  const raw: { u: number; alt: number; az: number; lit: boolean }[] = [];
  for (let u = a; u <= b; u += STEP) { const l = at(u); if (l) raw.push({ u, alt: Math.max(0, l.alt), az: l.az, lit: l.sunlit }); }
  if (raw.length < 2) return null;
  // Faced toward the top of the whole trip, so both ends of the path stay in front of you.
  const mid = raw.reduce((m, r) => (r.alt > m.alt ? r : m)).az, rel = (az: number) => ((az - mid + 540) % 360) - 180;
  const flat = (alt: number, az: number) => { const f = alt * RAD, l = rel(az) * RAD, c = Math.cos(f) * Math.cos(l); if (c < -0.5) return null; const k = 2 / (1 + c); return { X: k * Math.cos(f) * Math.sin(l), Y: k * Math.sin(f) }; };
  // Wide enough for the whole path, and never so close that a low pass looks like a high one.
  const all = raw.map(r => flat(r.alt, r.az) ?? { X: 0, Y: 0 }), half = Math.max(1.3, Math.max(...all.map(q => Math.abs(q.X))) + 0.2, Math.max(...all.map(q => q.Y)) * HALF / (Y0 - TOP)), k = HALF / half;
  const pts: Pt[] = raw.map((r, i) => ({ ...r, x: X0 + all[i].X * k, y: Y0 - all[i].Y * k, on: p.seen && r.u >= s0 && r.u <= s1 }));
  const near = (u: number) => pts.reduce((m, q) => (Math.abs(q.u - u) < Math.abs(m.u - u) ? q : m));
  const line = (list: Pt[]) => list.map((q, i) => (i ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1)).join('');
  const peak = near(p.peak.getTime()), first = near(s0), last = near(s1), shown = pts.filter(q => q.on);

  const labels: Label[] = [], free = (x: number, y: number, w = 34) => x > 14 && x < W - 14 && y > 9 && y < Y0 - 3 && labels.every(l => Math.abs(l.x - x) >= w || Math.abs(l.y - y) >= 12);
  labels.push({ x: peak.x, y: peak.y - 13, text: `${fmtNum(Math.round(p.maxAlt))}°`, cls: 'top' });
  // The time at each whole minute, written inside the arc.
  const cx = (pts[0].x + pts[pts.length - 1].x) / 2, cy = Y0 - (Y0 - peak.y) * 0.2, ticks: Pt[] = [];
  const span = shown.length ? shown : pts.filter(q => q.alt > 10);
  if (span.length) for (let u = Math.ceil((span[0].u - 20e3) / MIN) * MIN; u <= span[span.length - 1].u + 20e3; u += MIN) {
    const q = near(u), dx = cx - q.x, dy = cy - q.y, n = Math.hypot(dx, dy) || 1, r = 12 + Math.abs(dx / n) * 9, x = q.x + dx / n * r, y = q.y + dy / n * r + 3.5;
    if (free(x, y, 32)) { labels.push({ x, y, text: fmtTime(new Date(u)), cls: 'tk' }); ticks.push(q); }
  }

  // The few bright things in that part of the sky at the top of the pass.
  const M = skyMatrix(p.peak, lat, lon), cat = useApp.getState().catalog;
  const place = (ra: number, dec: number) => { const h = altAzOf(mul(M, equToVec(ra, dec))), f = flat(h.alt, h.az); return { alt: h.alt, x: f ? X0 + f.X * k : -99, y: f ? Y0 - f.Y * k : -99 }; };
  const inView = (o: { alt: number; x: number; y: number }) => o.alt > 3 && o.x > 8 && o.x < W - 8 && o.y > 8;
  const clear = (x: number, y: number) => pts.every(q => Math.abs(q.x - x) > 18 || Math.abs(q.y - y + 3) > 8);
  const name = (id: string) => (cat ? nameOf(getObj(cat, id), lang) : '');
  const tag = (x: number, y: number, gap: number, text: string, cls = 'nm') => { if (!text) return; for (const yy of [y + gap, y - gap + 6]) if (free(x, yy, 28 + text.length * 2.6) && clear(x, yy)) { labels.push({ x, y: yy, text, cls }); return; } };
  const bodies = bodyStates(p.peak, lat, lon), sunB = bodies.find(x => x.id === 'sun'), sun = sunB ? place(sunB.ra, sunB.dec) : null, sunAlt = sun?.alt ?? -90;
  const moonB = bodies.find(x => x.id === 'moon'), moonAt = moonB ? place(moonB.ra, moonB.dec) : null, moon = moonAt && inView(moonAt) ? { ...moonAt, phase: moonB!.phase, sunSide: sun && sun.x < moonAt.x ? -1 : 1 } : null;
  if (moon) tag(moon.x, moon.y, 19, name('moon'), 'nm hi');
  const sunUp = sun && inView(sun) ? sun : null; if (sunUp) tag(sunUp.x, sunUp.y, 21, name('sun'), 'nm hi');
  const planets = bodies.filter(x => PLANETS[x.id]).map(x => ({ id: x.id, ...place(x.ra, x.dec) })).filter(q => inView(q) && sunAlt < 0);
  planets.forEach(q => tag(q.x, q.y, 12, name(q.id), 'nm warm'));
  const stars: { x: number; y: number; r: number; o: number }[] = [];
  if (cat && sunAlt < -3) {
    const limit = sunAlt < -9 ? 2.7 : 1, found: { i: number; mag: number; x: number; y: number }[] = [];
    for (let i = 0; i < cat.count; i++) { const mag = cat.mag[i]; if (mag > limit) continue; const q = place(cat.ra[i], cat.dec[i]); if (inView(q)) found.push({ i, mag, x: q.x, y: q.y }); }
    found.sort((m, n) => m.mag - n.mag);
    found.slice(0, 22).forEach(f => stars.push({ x: f.x, y: f.y, r: Math.max(0.55, 1.6 - f.mag * 0.36), o: Math.max(0.3, 0.9 - f.mag * 0.2) }));
    found.filter(f => f.mag < 1.6).slice(0, 4).forEach(f => { const hip = cat.hip[f.i]; if (cat.starNames[hip]?.n) tag(f.x, f.y, 12, name('star:' + hip)); });
  }
  const compass = DIRS.map((key, i) => ({ key, i, f: Math.abs(rel(i * 45)) < 100 ? flat(0, i * 45) : null })).filter(c => c.f).map(c => ({ x: X0 + c.f!.X * k, text: t(`dirName.${c.key}` as StringKey), main: c.i % 2 === 0 }))
    .filter(c => { const w = 8 + c.text.length * 2.9; return c.x > w && c.x < W - w; }).filter((c, _, list) => c.main || list.every(o => o === c || Math.abs(o.x - c.x) > 16 + (o.text.length + c.text.length) * 2.9));
  const sky = sunAlt > 0 ? ['#1b4372', '#4c80b0'] : sunAlt > -6 ? ['#0d183e', '#27376a'] : sunAlt > -12 ? ['#080d28', '#141d46'] : ['#050818', '#0b122e'];
  const chord = shown.length > 1 && Math.hypot(last.x - first.x, last.y - first.y) > 24;
  // A low pass needs less sky above it.
  const crop = Math.round(Math.max(0, Math.min(84, Math.min(peak.y, ...labels.filter(l => l.cls !== 'nm').map(l => l.y)) - 64)));
  return { crop, facing: mid, whole: line(pts), on: line(shown), peak, first, last, ticks, labels, stars, planets, moon, sunUp, compass, sky, chord,
    glow: sun && sunAlt <= 0 && sunAlt > -18 ? { x: Math.max(-60, Math.min(W + 60, sun.x)), o: Math.max(0.12, 0.75 + sunAlt / 24) } : null,
    fromShadow: p.seen && first.alt > 12 && !near(s0 - 2 * STEP).lit, toShadow: p.seen && last.alt > 12 && !near(s1 + 2 * STEP).lit };
}

export function PassChart({ p }: { p: FullPass }) {
  const tt = useT(), place = useApp(s => s.location), lang = useApp(s => s.lang), ready = useApp(s => !!s.catalog);
  const g = useMemo(() => build(p, place.lat, place.lon, lang), [p, place.lat, place.lon, lang, ready]);
  if (!g) return null;
  const uid = 'pc' + p.start.getTime(), fact = (key: StringKey, q: Pt) => (
    <div><span className="k">{tt(key)}</span><span className="v num">{fmtTime(new Date(q.u))}</span><span className="d num">{fmtNum(Math.round(q.alt))}° · {compassName(q.az)}</span></div>
  );
  return (
    <div className="passbox">
      <svg className="passchart" viewBox={`0 ${g.crop} ${W} ${H - g.crop}`} role="img" aria-label={tt('when.chartAria')} style={{ direction: 'ltr' }}>
        <defs>
          <linearGradient id={uid + 's'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={g.sky[0]} /><stop offset="1" stopColor={g.sky[1]} /></linearGradient>
          <radialGradient id={uid + 'g'}><stop offset="0" stopColor="#ffb070" stopOpacity="0.9" /><stop offset="0.45" stopColor="#f0805c" stopOpacity="0.35" /><stop offset="1" stopColor="#f0805c" stopOpacity="0" /></radialGradient>
          <radialGradient id={uid + 'h'}><stop offset="0" stopColor="#fff3d6" stopOpacity="0.5" /><stop offset="1" stopColor="#fff3d6" stopOpacity="0" /></radialGradient>
          {/* The path fades in and out at its two ends. */}
          <linearGradient id={uid + 'l'} gradientUnits="userSpaceOnUse" x1={g.first.x} y1={g.first.y} x2={g.last.x} y2={g.last.y}><stop offset="0" stopColor="#fff" stopOpacity="0.15" /><stop offset="0.14" stopColor="#fff" /><stop offset="0.86" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0.15" /></linearGradient>
          <clipPath id={uid + 'c'}><rect width={W} height={Y0 + 1} /></clipPath>
          <clipPath id={uid + 'm'}>{g.moon && <circle cx={g.moon.x} cy={g.moon.y} r="6.5" />}</clipPath>
        </defs>
        <rect y={g.crop} width={W} height={H - g.crop} fill={`url(#${uid}s)`} />
        <g clipPath={`url(#${uid}c)`}>
          {g.glow && <ellipse cx={g.glow.x} cy={Y0} rx="150" ry="70" fill={`url(#${uid}g)`} opacity={g.glow.o} />}
          {g.stars.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#e6edff" opacity={s.o} />)}
          {g.planets.map(q => <circle key={q.id} cx={q.x} cy={q.y} r="2.4" fill={PLANETS[q.id]} />)}
          {g.moon && <g><circle cx={g.moon.x} cy={g.moon.y} r="17" fill={`url(#${uid}h)`} /><circle cx={g.moon.x} cy={g.moon.y} r="6.5" fill="#f4efdc" /><circle cx={g.moon.x - g.moon.sunSide * g.moon.phase * 13} cy={g.moon.y} r="6.9" fill="#1b2140" clipPath={`url(#${uid}m)`} opacity={g.moon.phase > 0.97 ? 0 : 0.9} /></g>}
          {g.sunUp && <g><circle cx={g.sunUp.x} cy={g.sunUp.y} r="24" fill={`url(#${uid}h)`} /><circle cx={g.sunUp.x} cy={g.sunUp.y} r="8" fill="#ffe7a0" /></g>}
          <path d={g.whole} fill="none" stroke="#c9d6ff" strokeOpacity={g.on ? 0.14 : 0.5} strokeWidth="1.2" strokeDasharray={g.on ? undefined : '2 5'} strokeLinecap="round" />
          {g.on && <path d={g.on} fill="none" stroke={g.chord ? `url(#${uid}l)` : '#fff'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
          {g.ticks.map(q => <circle key={q.u} cx={q.x} cy={q.y} r="1.9" fill="#fff" opacity={g.on ? 0.95 : 0.6} />)}
          <circle cx={g.peak.x} cy={g.peak.y} r="13" fill={`url(#${uid}h)`} />
          <g transform={`translate(${g.peak.x} ${g.peak.y}) rotate(-24) scale(0.8)`} fill="#ffe9b8"><rect x="-10" y="-2.6" width="6.4" height="5.2" rx="0.8" /><rect x="3.6" y="-2.6" width="6.4" height="5.2" rx="0.8" /><rect x="-2.4" y="-3.6" width="4.8" height="7.2" rx="1.2" /><rect x="-4" y="-0.6" width="8" height="1.2" /></g>
          {g.labels.map((l, i) => <text key={i} x={l.x} y={l.y} textAnchor="middle" className={l.cls}>{l.text}</text>)}
        </g>
        {/* The ground: low hills against the last light. */}
        <path d={`M0 ${Y0}c20-5 38-5 58-1s34 3 52-2s42-6 62-1s36 4 56 0s40-6 60-2s34 4 52 1V${H}H0z`} fill="#04060d" />
        {g.compass.map(c => <text key={c.text} x={c.x} y={Y0 + 21} textAnchor="middle" className={c.main ? 'cp main' : 'cp'}>{c.text}</text>)}
      </svg>
      <p className="passcap">{tt('when.facing', { dir: compassName(g.facing) })}</p>
      <div className="passfacts">{fact('when.pStart', g.first)}{fact('when.pPeak', g.peak)}{fact('when.pEnd', g.last)}</div>
      {g.fromShadow && <p className="passnote">{tt('when.outShadow', { time: fmtTime(p.start) })}</p>}
      {g.toShadow && <p className="passnote">{tt('when.inShadow', { time: fmtTime(p.end) })}</p>}
      <button className="secondary passgo" onClick={() => withFeature('timeTravel', () => jumpTo(p.peak, p.id))}><Icon name="sat" size={18} />{tt('when.seeInSky')}</button>
    </div>
  );
}
