// A drawing of one satellite pass as it will look from here: the sky as you face the pass, the compass along the horizon,
// height up the side, the path with its times, and the bright stars, planets, Moon and Sun that stand near it.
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

const W = 340, H = 232, X0 = W / 2, Y0 = 194 /* horizon */, YT = 18 /* overhead */, STEP = 10e3, MIN = 60e3;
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
  const rel = (az: number) => ((az - p.azAtPeak + 540) % 360) - 180;
  const raw: { u: number; alt: number; az: number; lit: boolean }[] = [];
  for (let u = a; u <= b; u += STEP) { const l = at(u); if (l) raw.push({ u, alt: Math.max(0, l.alt), az: l.az, lit: l.sunlit }); }
  if (raw.length < 2) return null;
  const half = Math.min(178, Math.max(62, Math.max(...raw.map(r => Math.abs(rel(r.az)))) + 14));
  const px = (az: number) => X0 + rel(az) / half * (W / 2 - 8), py = (alt: number) => Y0 - alt / 90 * (Y0 - YT);
  const pts: Pt[] = raw.map(r => ({ ...r, x: px(r.az), y: py(r.alt), on: p.seen && r.u >= s0 && r.u <= s1 }));
  const near = (u: number) => pts.reduce((m, q) => (Math.abs(q.u - u) < Math.abs(m.u - u) ? q : m));
  const path = (on: boolean) => { let d = ''; pts.forEach((q, i) => { const prev = pts[i - 1]; if (q.on === on) d += (prev && prev.on === on ? 'L' : prev ? `M${prev.x.toFixed(1)} ${prev.y.toFixed(1)}L` : 'M') + `${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }); return d; };
  const peak = near(p.peak.getTime()), first = near(s0), last = near(s1), tail = pts[pts.length - 1], before = pts[pts.length - 4] ?? pts[0];

  // Labels push away from the arc, and one is dropped when it would sit on another.
  const labels: Label[] = [{ x: 12, y: py(30) - 4, text: '', cls: '' }, { x: 12, y: py(60) - 4, text: '', cls: '' }], free = (x: number, y: number, w = 38) => x > 16 && x < W - 16 && y > 10 && labels.every(l => Math.abs(l.x - x) >= w || Math.abs(l.y - y) >= 12);
  const out = (q: Pt, far = 0, side = 1) => {
    const i = pts.indexOf(q), q0 = pts[Math.max(0, i - 2)], q1 = pts[Math.min(pts.length - 1, i + 2)], tx = q1.x - q0.x, ty = q1.y - q0.y, n = Math.hypot(tx, ty) || 1;
    let nx = -ty / n, ny = tx / n; if (ny > 0 || (ny === 0 && nx * (q.x - peak.x) < 0)) { nx = -nx; ny = -ny; }
    const r = (10 + Math.abs(nx) * 12 + far) * side; return { x: q.x + nx * r, y: q.y + ny * r + 3.5 };
  };
  const stamp = (q: Pt, cls: string, far = 0, both = true) => {
    const text = fmtTime(new Date(q.u)); if (labels.some(l => l.text === text)) return;
    for (const side of both ? [1, -1] : [1]) { const o = out(q, far, side); if (free(o.x, o.y)) { labels.push({ x: o.x, y: o.y, text, cls }); return; } }
  };
  stamp(peak, 'tk hi', 9); if (first !== peak) stamp(first, 'tk'); if (last !== peak) stamp(last, 'tk');
  const ticks: Pt[] = [];
  for (let u = Math.ceil(a / MIN) * MIN; u <= b; u += MIN) { const q = near(u); ticks.push(q); if (q.alt > 4) stamp(q, 'tk dim', 0, false); }

  // What else is in that part of the sky at the top of the pass.
  const M = skyMatrix(p.peak, lat, lon), cat = useApp.getState().catalog, place = (ra: number, dec: number) => { const h = altAzOf(mul(M, equToVec(ra, dec))); return { alt: h.alt, r: rel(h.az), x: px(h.az), y: py(h.alt) }; };
  const bodies = bodyStates(p.peak, lat, lon), sunB = bodies.find(x => x.id === 'sun'), sun = sunB ? place(sunB.ra, sunB.dec) : null, sunAlt = sun?.alt ?? -90;
  const inView = (o: { alt: number; r: number }) => o.alt > 1.5 && Math.abs(o.r) < half - 3;
  const name = (id: string) => (cat ? nameOf(getObj(cat, id), lang) : ''), clear = (x: number, y: number) => pts.every(q => Math.abs(q.x - x) > 20 || Math.abs(q.y - y + 3) > 8);
  const tag = (x: number, y: number, gap: number, text: string) => { if (!text) return; for (const yy of [y + gap, y - gap + 6]) if (yy < Y0 - 3 && free(x, yy, 30 + text.length * 2.6) && clear(x, yy)) { labels.push({ x, y: yy, text, cls: 'nm' }); return; } };
  const moonB = bodies.find(x => x.id === 'moon'), moonAt = moonB ? place(moonB.ra, moonB.dec) : null, moon = moonAt && inView(moonAt) ? { ...moonAt, phase: moonB!.phase, sunSide: sun && sun.r < moonAt.r ? -1 : 1 } : null;
  if (moon) tag(moon.x, moon.y, 19, name('moon'));
  const sunUp = sun && inView(sun) ? sun : null; if (sunUp) tag(sunUp.x, sunUp.y, 22, name('sun'));
  const planets = bodies.filter(x => PLANETS[x.id]).map(x => ({ id: x.id, ...place(x.ra, x.dec) })).filter(q => inView(q) && sunAlt < 0);
  planets.forEach(q => tag(q.x, q.y, 13, name(q.id)));
  const stars: { x: number; y: number; r: number; o: number }[] = [];
  if (cat && sunAlt < -3) {
    const limit = sunAlt < -9 ? 3.4 : 1.2, found: { i: number; mag: number; x: number; y: number }[] = [];
    for (let i = 0; i < cat.count; i++) { const mag = cat.mag[i]; if (mag > limit) continue; const q = place(cat.ra[i], cat.dec[i]); if (inView(q)) found.push({ i, mag, x: q.x, y: q.y }); }
    found.sort((m, n) => m.mag - n.mag);
    found.slice(0, 60).forEach(f => stars.push({ x: f.x, y: f.y, r: Math.max(0.6, 2.3 - f.mag * 0.5), o: Math.min(1, 1.05 - f.mag * 0.2) }));
    found.filter(f => f.mag < 1.6).slice(0, 4).forEach(f => { const hip = cat.hip[f.i]; if (cat.starNames[hip]?.n) tag(f.x, f.y, 13, name('star:' + hip)); });
  }
  const step = half > 112 ? 2 : 1, compass = DIRS.map((k, i) => ({ k, i, r: rel(i * 45) })).filter(c => c.i % step === 0 && Math.abs(c.r) < half - 5).map(c => ({ x: X0 + c.r / half * (W / 2 - 8), text: t(`dirName.${c.k}` as StringKey), main: c.i % 2 === 0 })).filter(c => { const w = 6 + c.text.length * 2.9; return c.x > w && c.x < W - w; });
  const sky = sunAlt > 0 ? ['#1b4372', '#4c80b0'] : sunAlt > -6 ? ['#0f1c46', '#2b3a6c'] : sunAlt > -12 ? ['#090f2c', '#161f48'] : ['#060a1a', '#0c1330'];
  return { pts, on: path(true), off: path(false), peak, first, last, ticks, labels, stars, planets, moon, sunUp, compass, sky, py, sunAlt,
    glow: sun && sunAlt <= 0 && sunAlt > -18 ? { x: sun.x, o: Math.max(0.12, 0.75 + sunAlt / 24) } : null,
    arrow: { x: tail.x, y: tail.y, a: Math.atan2(tail.y - before.y, tail.x - before.x) * 180 / Math.PI },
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
      <svg className="passchart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tt('when.chartAria')} style={{ direction: 'ltr' }}>
        <defs>
          <linearGradient id={uid + 's'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={g.sky[0]} /><stop offset="1" stopColor={g.sky[1]} /></linearGradient>
          <radialGradient id={uid + 'g'}><stop offset="0" stopColor="#ffb070" stopOpacity="0.95" /><stop offset="0.45" stopColor="#f0805c" stopOpacity="0.4" /><stop offset="1" stopColor="#f0805c" stopOpacity="0" /></radialGradient>
          <radialGradient id={uid + 'h'}><stop offset="0" stopColor="#ffe9b8" stopOpacity="0.55" /><stop offset="1" stopColor="#ffe9b8" stopOpacity="0" /></radialGradient>
          <clipPath id={uid + 'c'}><rect width={W} height={Y0} rx="14" /></clipPath>
          <clipPath id={uid + 'm'}>{g.moon && <circle cx={g.moon.x} cy={g.moon.y} r="7.5" />}</clipPath>
          <filter id={uid + 'b'} x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="3" /></filter>
        </defs>
        <rect width={W} height={H} rx="14" fill="#05070f" />
        <g clipPath={`url(#${uid}c)`}>
          <rect width={W} height={Y0} fill={`url(#${uid}s)`} />
          {g.glow && <ellipse cx={g.glow.x} cy={Y0} rx="150" ry="74" fill={`url(#${uid}g)`} opacity={g.glow.o} />}
          {[30, 60].map(a => <line key={a} x1="0" x2={W} y1={g.py(a)} y2={g.py(a)} stroke="#aac3ff" strokeOpacity="0.13" strokeDasharray="2 5" />)}
          {g.stars.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#eef3ff" opacity={s.o} />)}
          {g.planets.map(q => <circle key={q.id} cx={q.x} cy={q.y} r="3.2" fill={PLANETS[q.id]} />)}
          {g.moon && <g><circle cx={g.moon.x} cy={g.moon.y} r="7.5" fill="#f1ecd8" /><circle cx={g.moon.x - g.moon.sunSide * g.moon.phase * 15} cy={g.moon.y} r="7.9" fill="#1b2140" clipPath={`url(#${uid}m)`} opacity={g.moon.phase > 0.97 ? 0 : 0.92} /></g>}
          {g.sunUp && <g><circle cx={g.sunUp.x} cy={g.sunUp.y} r="26" fill={`url(#${uid}h)`} /><circle cx={g.sunUp.x} cy={g.sunUp.y} r="9" fill="#ffe7a0" /></g>}
          {g.off && <path d={g.off} fill="none" stroke="#aac3ff" strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="1 5" strokeLinecap="round" />}
          {g.on && <><path d={g.on} fill="none" stroke="#f2c879" strokeWidth="6" strokeOpacity="0.5" strokeLinecap="round" filter={`url(#${uid}b)`} /><path d={g.on} fill="none" stroke="#ffe3ad" strokeWidth="2.2" strokeLinecap="round" /></>}
          {g.ticks.map(q => <circle key={q.u} cx={q.x} cy={q.y} r={q.on ? 2.6 : 2} fill={q.on ? '#fff' : '#aac3ff'} opacity={q.on ? 1 : 0.7} />)}
          <path d="M0 0l-7 -3.6v7.2z" fill={g.pts[g.pts.length - 1].on ? '#ffe3ad' : '#aac3ff'} opacity="0.9" transform={`translate(${g.arrow.x} ${g.arrow.y}) rotate(${g.arrow.a})`} />
          <circle cx={g.peak.x} cy={g.peak.y} r="17" fill={`url(#${uid}h)`} />
          <g transform={`translate(${g.peak.x} ${g.peak.y}) rotate(-24)`} fill={g.peak.on ? '#fff3d6' : '#c3d0f2'}><rect x="-10" y="-2.6" width="6.4" height="5.2" rx="0.8" /><rect x="3.6" y="-2.6" width="6.4" height="5.2" rx="0.8" /><rect x="-2.4" y="-3.6" width="4.8" height="7.2" rx="1.2" /><rect x="-4" y="-0.6" width="8" height="1.2" /></g>
          {[30, 60].map(a => <text key={a} x="7" y={g.py(a) - 4} className="ax">{a}°</text>)}
          {g.labels.filter(l => l.text).map((l, i) => <text key={i} x={l.x} y={l.y} textAnchor="middle" className={l.cls}>{l.text}</text>)}
        </g>
        <line x1="0" x2={W} y1={Y0} y2={Y0} stroke="#aac3ff" strokeOpacity="0.4" />
        {g.compass.map(c => <g key={c.text}><line x1={c.x} x2={c.x} y1={Y0} y2={Y0 + 5} stroke="#aac3ff" strokeOpacity="0.5" /><text x={c.x} y={Y0 + 21} textAnchor="middle" className={c.main ? 'cp main' : 'cp'}>{c.text}</text></g>)}
      </svg>
      <p className="passcap">{tt('when.facing', { dir: compassName(p.azAtPeak) })}</p>
      <div className="passfacts">{fact('when.pStart', g.first)}{fact('when.pPeak', g.peak)}{fact('when.pEnd', g.last)}</div>
      {g.fromShadow && <p className="passnote">{tt('when.outShadow', { time: fmtTime(p.start) })}</p>}
      {g.toShadow && <p className="passnote">{tt('when.inShadow', { time: fmtTime(p.end) })}</p>}
      <button className="secondary passgo" onClick={() => withFeature('timeTravel', () => jumpTo(p.peak, p.id))}><Icon name="sat" size={18} />{tt('when.seeInSky')}</button>
    </div>
  );
}
