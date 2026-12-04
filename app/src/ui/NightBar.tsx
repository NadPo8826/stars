// "When can I see it tonight?" On the object page it is a small picture: the object's path over the horizon from sunset
// to sunrise, with the hours along the bottom. On the card over the sky, where room is short, it is one sentence.
// "Seen" means above the horizon with the sky dark enough, by the same rule as the "visible from" line.
import { useMemo, type ReactNode } from 'react';
import { altAzOf, bodyDir, equToVec, mul, nightInfo, skyMatrix } from '../core/astro';
import { simNow, useApp } from '../core/store';
import { fmtTime, useT } from '../core/i18n';
import type { SkyObj } from '../core/types';

const STEPS = 96, FIXED = new Set(['star', 'dso', 'constellation', 'shower', 'comet', 'asteroid']);
type Span = [number, number];
/** Where a value that changes steadily between two samples crosses `level`, as a fraction of the step. */
const cross = (a: number, b: number, level: number) => (level - a) / (b - a);

function nightPath(obj: SkyObj, lat: number, lon: number, at: number) {
  const n = nightInfo(new Date(at), lat, lon); if (!n.sunset || !n.sunrise) return null;
  const t0 = n.sunset.getTime(), span = n.sunrise.getTime() - t0; if (span < 3600e3 || span > 20 * 3600e3) return null;
  const fixed = FIXED.has(obj.kind) ? equToVec(obj.ra, obj.dec) : null, alt: number[] = [], sun: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const d = new Date(t0 + span * i / STEPS), v = fixed ?? bodyDir(obj.id, d, lat, lon); if (!v) return null;
    const m = skyMatrix(d, lat, lon), sv = bodyDir('sun', d, lat, lon); if (!sv) return null;
    // The Sun's depth is taken without the air's bending, as the "visible from" line takes it, so the two agree.
    alt.push(altAzOf(mul(m, v)).alt); sun.push(altAzOf(mul(m, sv)).alt);
  }
  // Planets and the brightest stars show in twilight, the Moon in any light. Everything else waits for a properly dark sky.
  const depth = obj.kind === 'moon' ? 0 : obj.kind === 'planet' || (obj.kind === 'star' && obj.mag <= 1.5) ? 6 : 12;
  // Stretches of the night, as fractions of it, in which `v` is on the wanted side of `level`.
  const spans = (v: number[], level: number, above: boolean): Span[] => {
    const out: Span[] = []; let from: number | null = null;
    const ok = (x: number) => (above ? x > level : x < level);
    for (let i = 0; i <= STEPS; i++) {
      if (ok(v[i]) && from === null) from = i === 0 ? 0 : (i - 1 + cross(v[i - 1], v[i], level)) / STEPS;
      if (!ok(v[i]) && from !== null) { out.push([from, (i - 1 + cross(v[i - 1], v[i], level)) / STEPS]); from = null; }
    }
    if (from !== null) out.push([from, 1]);
    return out;
  };
  // Rising and setting are counted as the almanacs do: the air lifts an object at the horizon by about half a degree.
  const up = spans(alt, obj.kind === 'moon' ? -0.83 : -0.57, true), dark = spans(sun, -depth, false), seen: Span[] = [], fourMin = 4 * 60e3 / span;
  for (const u of up) for (const d of dark) { const a = Math.max(u[0], d[0]), b = Math.min(u[1], d[1]); if (b - a > fourMin) seen.push([a, b]); }
  // The best moment to look: the highest point while it can be seen.
  let top = null as { f: number; alt: number } | null;
  const altAt = (f: number) => { const i = Math.min(STEPS - 1, Math.floor(f * STEPS)); return alt[i] + (alt[i + 1] - alt[i]) * (f * STEPS - i); };
  const tryTop = (f: number) => { const a = altAt(f); if (!top || a > top.alt + 0.05) top = { f, alt: a }; };
  for (const w of seen) { tryTop(w[0]); for (let i = Math.ceil(w[0] * STEPS); i / STEPS <= w[1]; i++) tryTop(i / STEPS); tryTop(w[1]); }
  // The samples are some minutes apart: where the highest one is a real summit, a parabola through it and its neighbours gives the minute.
  if (top) {
    const i = Math.round(top.f * STEPS), a = alt[i - 1], b = alt[i], c = alt[i + 1];
    if (Math.abs(top.f * STEPS - i) < 1e-6 && a !== undefined && c !== undefined && b >= a && b >= c && a - 2 * b + c < 0) {
      const d = 0.5 * (a - c) / (a - 2 * b + c), f = (i + d) / STEPS;
      if (seen.some(w => f >= w[0] && f <= w[1])) top = { f, alt: b - 0.25 * (a - c) * d };
    }
  }
  return { t0, span, alt, up, seen, top, dark: dark[0] ? [dark[0][0], dark[dark.length - 1][1]] as Span : null,
    rise: up.find(u => u[0] > 0)?.[0] ?? null, set: up.find(u => u[1] < 1)?.[1] ?? null };
}

const W = 358, PAD = 18, Y0 = 118, TOP = 22, H = 142, CHAR = 6.7;

/** `fallback` is shown where there is no night to draw (the Sun, satellites, the polar day). */
export function NightBar({ obj, compact, fallback = null }: { obj: SkyObj; compact?: boolean; fallback?: ReactNode }) {
  const tt = useT(), loc = useApp(s => s.location), tick = Math.floor(simNow() / 6e5);
  const p = useMemo(() => {
    if (obj.kind === 'sun' || obj.kind === 'satellite') return null;
    try { return nightPath(obj, loc.lat, loc.lon, simNow()); } catch { return null; }
  }, [obj.id, loc.lat, loc.lon, tick]);
  if (!p) return <>{fallback}</>;
  const time = (f: number) => fmtTime(new Date(p.t0 + p.span * f)), w = p.seen;
  const whole = w.length === 1 && !!p.dark && w[0][0] <= p.dark[0] + 0.004 && w[0][1] >= p.dark[1] - 0.004;
  const line = !w.length ? tt('night.none')
    : w.length > 1 ? tt('night.window2', { a: time(w[0][0]), b: time(w[0][1]), c: time(w[1][0]), d: time(w[1][1]) })
    : tt(whole ? 'night.all' : 'night.window', { a: time(w[0][0]), b: time(w[0][1]) });
  if (compact || !p.up.length) {
    return <div className="nightline num">{line}{compact && p.top && w.length > 0 && <span> · {tt('night.top', { t: time(p.top.f) })}</span>}</div>;
  }

  // Hebrew reads the night from the right (evening) to the left (morning).
  const rtl = document.documentElement.dir === 'rtl', x = (f: number) => (rtl ? W - PAD - f * (W - 2 * PAD) : PAD + f * (W - 2 * PAD)), y = (a: number) => Y0 - Math.max(0, a) / 90 * (Y0 - TOP);
  const pt = (f: number) => { const i = Math.min(STEPS - 1, Math.floor(f * STEPS)), k = f * STEPS - i; return `${x(f).toFixed(1)} ${y(p.alt[i] + (p.alt[i + 1] - p.alt[i]) * k).toFixed(1)}`; };
  // One stretch of the curve, with the exact ends added to the samples between them.
  const curve = ([a, b]: Span) => { const fs = [a]; for (let i = Math.ceil(a * STEPS + 1e-6); i / STEPS < b; i++) fs.push(i / STEPS); fs.push(b); return fs.map((f, i) => (i ? 'L' : 'M') + pt(f)).join(''); };
  const area = (s: Span) => `${curve(s)}L${x(s[1]).toFixed(1)} ${Y0}L${x(s[0]).toFixed(1)} ${Y0}z`;
  // A label centred on `cx`, kept inside the picture.
  const label = (text: string, cx: number, cy: number, cls: string) => { const half = text.length * CHAR / 2 + 2; return <text className={cls} x={Math.max(half, Math.min(W - half, cx))} y={cy} textAnchor="middle">{text}</text>; };
  const out = rtl ? 1 : -1, hours: number[] = [];
  for (let t = Math.ceil(p.t0 / 3600e3) * 3600e3; t < p.t0 + p.span; t += 3600e3) if (new Date(t).getHours() % 3 === 0) hours.push((t - p.t0) / p.span);
  const riseText = p.rise !== null ? tt('night.rise', { t: time(p.rise) }) : '', setText = p.set !== null ? tt('night.set', { t: time(p.set) }) : '';
  const topText = p.top ? tt('night.top', { t: time(p.top.f) }) : '', now = (simNow() - p.t0) / p.span, nowOn = now >= 0 && now <= 1;
  // The word "now" gives way where it would sit on the label of the highest point.
  const nowHidden = !!p.top && y(p.top.alt) < TOP + 26 && Math.abs(x(now) - x(p.top.f)) < topText.length * CHAR / 2 + 26;
  return (
    <div className="nightpath num">
      <div className="cap">{tt('night.title')}</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={line}>
        <defs><linearGradient id="np-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F2C879" stopOpacity="0.32" /><stop offset="1" stopColor="#F2C879" stopOpacity="0" /></linearGradient></defs>
        {p.up.map((s, i) => <path key={'u' + i} className="np-up" d={curve(s)} />)}
        {p.seen.map((s, i) => <path key={'a' + i} d={area(s)} fill="url(#np-fill)" />)}
        {p.seen.map((s, i) => <path key={'s' + i} className="np-seen" d={curve(s)} />)}
        <line className="np-axis" x1={PAD - 8} y1={Y0} x2={W - PAD + 8} y2={Y0} />
        {hours.map(f => <g key={f}><line className="np-axis" x1={x(f)} y1={Y0} x2={x(f)} y2={Y0 + 5} /><text className="np-hour" x={x(f)} y={Y0 + 18} textAnchor="middle">{time(f)}</text></g>)}
        {nowOn && <line className="np-now" x1={x(now)} y1={TOP - 6} x2={x(now)} y2={Y0} />}
        {nowOn && !nowHidden && label(tt('night.now'), x(now), TOP - 11, 'np-hour np-nowt')}
        {p.rise !== null && <><circle className="np-dot" cx={x(p.rise)} cy={Y0} r={4} />{label(riseText, x(p.rise) + out * (riseText.length * CHAR / 2 + 9), Y0 - 9, 'np-edge')}</>}
        {p.set !== null && <><circle className="np-dot" cx={x(p.set)} cy={Y0} r={4} />{label(setText, x(p.set) - out * (setText.length * CHAR / 2 + 9), Y0 - 9, 'np-edge')}</>}
        {p.top && <><circle className="np-top" cx={x(p.top.f)} cy={y(p.top.alt)} r={4.5} />{label(topText, x(p.top.f), y(p.top.alt) - 10, 'np-peak')}</>}
      </svg>
      <div className="nightline">{line}</div>
    </div>
  );
}
