// "Is tonight good for stargazing?": clouds during the dark hours plus moonlight, as one verdict.
// Everyone gets the verdict; Plus adds the hour-by-hour picture and the best time to go out.
import { useEffect, useMemo, useState } from 'react';
import { altAzOf, bodyStates, equToVec, mul, skyMatrix } from '../core/astro';
import { cloudAt, getForecast, type Forecast } from '../core/weather';
import { can, openPaywall, useEntitlements } from '../core/entitlements';
import { fmtNum, fmtTime, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { Icon } from './icons';

const HOUR = 3600e3, CLEAR = 30;
type Verdict = 'excellent' | 'good' | 'fair' | 'poor';
interface Night { hours: { t: number; cloud: number }[]; mean: number; moonGlow: number; moon: 'Dark' | 'Some' | 'Bright'; verdict: Verdict; sky: 'clear' | 'partly' | 'mostly' | 'overcast'; best: [number, number] | null; }

/** Judges one night (from `from` to `to`, in ms). Null when the forecast does not cover it. */
function judge(f: Forecast, from: number, to: number, moonLit: number, lat: number, lon: number): Night | null {
  const hours: Night['hours'] = [];
  for (let t = Math.ceil(from / HOUR) * HOUR; t <= to && hours.length < 16; t += HOUR) { const c = cloudAt(f, t); if (c === null) return null; hours.push({ t, cloud: c }); }
  if (hours.length < 2) return null;
  const mean = hours.reduce((s, h) => s + h.cloud, 0) / hours.length;
  // Moonlight only matters while the Moon is up.
  const moonUp = hours.filter(h => { const d = new Date(h.t), m = bodyStates(d, lat, lon).find(b => b.id === 'moon'); return !!m && altAzOf(mul(skyMatrix(d, lat, lon), equToVec(m.ra, m.dec))).alt > 5; }).length / hours.length;
  const moonGlow = moonLit * moonUp, sky = mean < 20 ? 'clear' : mean < 50 ? 'partly' : mean < 80 ? 'mostly' : 'overcast';
  const verdict: Verdict = sky === 'overcast' ? 'poor' : sky === 'mostly' ? 'fair' : sky === 'clear' ? (moonGlow < 0.35 ? 'excellent' : 'good') : (moonGlow < 0.35 ? 'good' : 'fair');
  // The longest run of mostly clear hours.
  let best: [number, number] | null = null, start = -1;
  hours.forEach((h, i) => {
    if (h.cloud < CLEAR && start < 0) start = i;
    if (start >= 0 && (h.cloud >= CLEAR || i === hours.length - 1)) { const end = h.cloud < CLEAR ? i : i - 1; if (!best || end - start > (best[1] - best[0]) / HOUR) best = [hours[start].t, hours[end].t]; start = -1; }
  });
  // Same wording as the Moon card above it (by how much of the Moon is lit), unless the Moon is hardly up while it is dark.
  const moon = moonUp < 0.15 || moonLit < 0.25 ? 'Dark' : moonLit > 0.7 ? 'Bright' : 'Some';
  return { hours, mean, moonGlow, moon, verdict, sky, best };
}

export function StargazingCard({ from, to, moonLit, lat, lon, title }: { from: number; to: number; moonLit: number; lat: number; lon: number; /** Heading, when the night is not tonight. */ title?: string }) {
  const tt = useT(), plus = can('forecast', useEntitlements(s => s.tier));
  const [f, setF] = useState<Forecast | null | undefined>(undefined);
  useEffect(() => { let live = true; setF(undefined); void getForecast(lat, lon).then(x => { if (live) setF(x); }); return () => { live = false; }; }, [lat, lon]);
  const hourKey = Math.floor(from / HOUR), night = useMemo(() => (f ? judge(f, from, to, moonLit, lat, lon) : null), [f, hourKey, Math.floor(to / HOUR), Math.round(moonLit * 20), lat, lon]);

  if (f === undefined) return <div className="card padded wx"><span className="muted">{tt('wx.loading')}</span></div>;
  if (!night) return <div className="card padded wx"><span className="muted">{tt(f ? 'wx.outOfRange' : 'wx.offline')}</span></div>;
  return (
    <div className={'card padded wx ' + night.verdict}>
      <div className="wx-head">
        <div><div className="eyebrow">{title ?? tt('wx.title')}</div><h3>{tt(`wx.${night.verdict}` as StringKey)}</h3></div>
        <b className="num wx-pct">{fmtNum(Math.round(night.mean))}%<small>{tt('wx.cloud')}</small></b>
      </div>
      <p className="soft">{tt(`wx.${night.sky}` as StringKey)} · {tt(`wx.moon${night.moon}` as StringKey)}</p>
      {plus ? <>
        <div className="wx-bars" role="img" aria-label={tt('wx.hourly')}>{night.hours.map(h => (
          <span key={h.t} className={h.cloud < CLEAR ? 'ok' : ''}><i style={{ height: `${Math.max(6, Math.round(h.cloud))}%` }} /><small className="num">{new Date(h.t).getHours()}</small></span>))}</div>
        <p className="wx-best">{night.best ? (night.best[0] === night.best[1] ? tt('wx.bestAt', { time: fmtTime(new Date(night.best[0])) }) : tt('wx.best', { from: fmtTime(new Date(night.best[0])), to: fmtTime(new Date(night.best[1] + HOUR)) })) : tt('wx.noBest')}</p>
      </> : <button className="quota" onClick={() => openPaywall('forecast')}><Icon name="lock" size={14} /> {tt('wx.hourly')} · <b>{tt('pay.title')}</b></button>}
      <p className="credit">{tt('wx.credit')}</p>
    </div>
  );
}
