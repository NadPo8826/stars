// The night at a glance: a bar for the Moon and each planet over the hours from sunset to sunrise, drawn while it is
// above the horizon, on a band that shades from twilight to full dark. A tap on a row shows that body in the sky.
import { useMemo } from 'react';
import { altAzOf, bodyStates, equToVec, mul, skyMatrix, sunAltitude, type NightInfo } from '../core/astro';
import { getObj, nameOf, type Catalog } from '../core/catalog';
import { fmtTime, isRtl, useT } from '../core/i18n';
import { useApp } from '../core/store';
import type { ObjId } from '../core/types';

const MIN = 60e3, HOUR = 3600e3, STEP = 10 * MIN;
const ROWS: { id: ObjId; color: string }[] = [
  { id: 'moon', color: '#E9ECF5' }, { id: 'planet:mercury', color: '#A7A9B4' }, { id: 'planet:venus', color: '#F5E9C8' },
  { id: 'planet:mars', color: '#E0937A' }, { id: 'planet:jupiter', color: '#D9C2B0' }, { id: 'planet:saturn', color: '#E2CF9C' },
  { id: 'planet:uranus', color: '#8FC7D2' }, { id: 'planet:neptune', color: '#7F9FE0' },
];
interface Row { id: ObjId; color: string; spans: [number, number][]; }

function compute(night: NightInfo, lat: number, lon: number, fallback: number) {
  const from = night.sunset ? night.sunset.getTime() - 40 * MIN : fallback, to = night.sunrise && night.sunrise.getTime() > from ? night.sunrise.getTime() + 40 * MIN : from + 14 * HOUR;
  const n = Math.ceil((to - from) / STEP), sky: number[] = [], up: boolean[][] = ROWS.map(() => []);
  for (let k = 0; k <= n; k++) {
    const d = new Date(from + k * STEP), m = skyMatrix(d, lat, lon), bodies = bodyStates(d, lat, lon);
    sky.push(sunAltitude(d, lat, lon));
    ROWS.forEach((r, i) => { const b = bodies.find(x => x.id === r.id); up[i].push(!!b && altAzOf(mul(m, equToVec(b.ra, b.dec))).alt > 0); });
  }
  const rows: Row[] = ROWS.map((r, i) => {
    const spans: [number, number][] = []; let s = -1;
    up[i].forEach((u, k) => { if (u && s < 0) s = k; if ((!u || k === n) && s >= 0) { spans.push([from + s * STEP, from + (u ? k : k - 1) * STEP]); s = -1; } });
    return { ...r, spans };
  });
  return { from, to, sky, rows };
}

export function NightChart({ night, lat, lon, onPick }: { night: NightInfo; lat: number; lon: number; onPick: (id: ObjId, at: Date) => void }) {
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog) as Catalog, bodies = useApp(s => s.bodies);
  const key = night.sunset?.getTime() ?? 0;
  const { from, to, sky, rows } = useMemo(() => compute(night, lat, lon, Date.now()), [key, lat, lon]);   // eslint-disable-line react-hooks/exhaustive-deps
  const W = 100, x = (t: number) => ((t - from) / (to - from)) * W;
  const shade = (alt: number) => (alt > 0 ? 'rgba(120,170,240,0.55)' : alt > -6 ? 'rgba(80,120,200,0.42)' : alt > -12 ? 'rgba(50,80,150,0.34)' : alt > -18 ? 'rgba(30,50,100,0.3)' : 'rgba(0,0,0,0.45)');
  const ticks: number[] = []; for (let h = Math.ceil(from / (2 * HOUR)) * 2 * HOUR; h <= to; h += 2 * HOUR) ticks.push(h);
  const shown = rows.filter(r => r.spans.length);
  // The sky's light along the night as one gradient (in reading direction), so the band has no seams.
  const band = `linear-gradient(to ${isRtl() ? 'left' : 'right'}, ${sky.map((a, k) => `${shade(a)} ${((k / (sky.length - 1)) * 100).toFixed(2)}%`).join(', ')})`;
  return (
    <div className="card padded night-chart">
      <div className="nc-ticks" aria-hidden="true">{ticks.map(h => <span key={h} style={{ insetInlineStart: `calc(var(--nc-name) + (100% - var(--nc-name)) * ${x(h) / W})` }}>{new Date(h).getHours()}</span>)}</div>
      {shown.map(r => {
        const name = nameOf(getObj(cat, r.id, bodies), lang), first = r.spans[0], last = r.spans[r.spans.length - 1];
        const startsIn = first[0] > from + STEP, endsIn = last[1] < to - STEP;
        return (
          <button key={r.id} className="nc-row" onClick={() => onPick(r.id, new Date(Math.max(first[0], Math.min(last[1], (first[0] + last[1]) / 2))))}
            aria-label={`${name}: ${startsIn ? tt('chart.rises', { time: fmtTime(new Date(first[0])) }) : ''} ${endsIn ? tt('chart.sets', { time: fmtTime(new Date(last[1])) }) : ''}`}>
            <span className="nc-name"><i style={{ background: r.color }} />{name}</span>
            <span className="nc-track" style={{ background: band }}>
              {r.spans.map(([a, b]) => <em key={a} style={{ insetInlineStart: `${x(a)}%`, width: `${Math.max(1.5, x(b) - x(a))}%`, background: r.color }} />)}
              {startsIn && <small className="nc-t" style={{ insetInlineStart: `${x(first[0])}%` }}>{fmtTime(new Date(first[0]))}</small>}
              {endsIn && <small className="nc-t end" style={{ insetInlineEnd: `${100 - x(last[1])}%` }}>{fmtTime(new Date(last[1]))}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
