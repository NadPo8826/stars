// "When is it up tonight?" as one thin bar from sunset to sunrise: gold where the object is above the horizon
// (brighter the higher it climbs), a pale edge for twilight at each end, and a white tick for the present moment.
import { useMemo } from 'react';
import { altAzOf, bodyDir, equToVec, mul, nightInfo, skyMatrix } from '../core/astro';
import { simNow, useApp } from '../core/store';
import { fmtTime, useT } from '../core/i18n';
import type { SkyObj } from '../core/types';
import { Icon } from './icons';

const STEPS = 36, FIXED = new Set(['star', 'dso', 'constellation', 'shower', 'comet', 'asteroid']);

/** `compact` (the card over the sky) puts the two times at the ends of the bar itself; the full page spells them out underneath. */
export function NightBar({ obj, compact }: { obj: SkyObj; compact?: boolean }) {
  const tt = useT(), loc = useApp(s => s.location), hour = Math.floor(simNow() / 3600e3);
  const bar = useMemo(() => {
    if (obj.kind === 'sun' || obj.kind === 'satellite') return null;
    try {
      const { lat, lon } = loc, n = nightInfo(new Date(simNow()), lat, lon); if (!n.sunset || !n.sunrise) return null;
      const t0 = n.sunset.getTime(), span = n.sunrise.getTime() - t0; if (span < 3600e3 || span > 20 * 3600e3) return null;
      const fixed = FIXED.has(obj.kind) ? equToVec(obj.ra, obj.dec) : null, stops: string[] = [];
      for (let i = 0; i <= STEPS; i++) {
        const d = new Date(t0 + span * i / STEPS), v = fixed ?? bodyDir(obj.id, d, lat, lon); if (!v) return null;
        const alt = altAzOf(mul(skyMatrix(d, lat, lon), v)).alt, a = alt <= 0 ? 0 : 0.3 + 0.7 * Math.min(1, alt / 35);
        stops.push(`rgba(242,200,121,${a.toFixed(2)}) ${(i / STEPS * 100).toFixed(1)}%`);
      }
      const pct = (d: Date | null, or: number) => d ? Math.max(0, Math.min(100, (d.getTime() - t0) / span * 100)) : or, dusk = pct(n.dusk, 50), dawn = pct(n.dawn, 50);
      return { t0, span, sunset: n.sunset, sunrise: n.sunrise, up: `linear-gradient(to right, ${stops.join(', ')})`,
        twilight: `linear-gradient(to right, rgba(130,170,255,0.4) 0%, rgba(130,170,255,0) ${dusk.toFixed(1)}%, rgba(130,170,255,0) ${dawn.toFixed(1)}%, rgba(130,170,255,0.4) 100%)` };
    } catch { return null; }
  }, [obj.id, loc.lat, loc.lon, hour]);
  if (!bar) return null;
  const now = (simNow() - bar.t0) / bar.span;
  const track = <div className="track"><i style={{ background: bar.twilight }} /><i style={{ background: bar.up }} />{now >= 0 && now <= 1 && <u style={{ left: `${(now * 100).toFixed(1)}%` }} />}</div>;
  const label = `${tt('obj.nightBar')}: ${tt('obj.sunset')} ${fmtTime(bar.sunset)}, ${tt('obj.sunrise')} ${fmtTime(bar.sunrise)}`;
  const cap = <div className="cap"><i />{tt('obj.nightCap')}</div>;
  if (compact) return (
    <div className="nightbar num" role="img" aria-label={label}>
      {cap}
      <div className="row"><span><Icon name="sunset" size={13} />{fmtTime(bar.sunset)}</span>{track}<span><Icon name="sunrise" size={13} />{fmtTime(bar.sunrise)}</span></div>
    </div>
  );
  return (
    <div className="nightbar num" role="img" aria-label={label}>
      {cap}
      {track}
      <div className="ends"><span>{tt('obj.sunset')} {fmtTime(bar.sunset)}</span><span>{tt('obj.sunrise')} {fmtTime(bar.sunrise)}</span></div>
    </div>
  );
}
