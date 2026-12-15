// The night at a glance: for each object, a line over the hours from sunset to sunrise that glows while the object is up,
// brightest when it stands highest. A ribbon on top shows the light of the sky; chips choose what is listed.
// A tap on a row shows that object in the sky at its best moment.
import { asterismCentre, asterismOf } from '../core/asterisms';
import { useMemo, useState } from 'react';
import { altAzOf, bodyStates, equToVec, mul, skyMatrix, sunAltitude, type NightInfo } from '../core/astro';
import { conCentre, getObj, nameOf, type Catalog } from '../core/catalog';
import { fmtTime, isRtl, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { useApp } from '../core/store';
import type { ObjId } from '../core/types';
import { ISS_ID, visiblePasses } from '../core/satellites';

const MIN = 60e3, HOUR = 3600e3, STEP = 10 * MIN;
type Group = 'planets' | 'iss' | 'stars' | 'cons' | 'deep' | 'saved';
const GROUPS: Group[] = ['planets', 'iss', 'stars', 'cons', 'deep', 'saved'];
const KEY = 'starloom.chart';
const PLANETS: [ObjId, string][] = [['moon', '#E9ECF5'], ['planet:mercury', '#B9BBC6'], ['planet:venus', '#F5E9C8'], ['planet:mars', '#E8957C'],
  ['planet:jupiter', '#E2CBB8'], ['planet:saturn', '#E8D49E'], ['planet:uranus', '#9AD3DD'], ['planet:neptune', '#8CAAF0']];
const CONS = ['Ori', 'UMa', 'Cas', 'Cyg', 'Leo', 'Sco', 'Sgr', 'Tau', 'Gem', 'Lyr', 'Peg', 'And', 'CMa', 'Boo', 'Vir', 'Cru', 'Cen', 'Per', 'Aql', 'Aur'];
const DEEP = ['M31', 'M42', 'M45', 'M44', 'M13', 'M8', 'M22', 'M7', 'NGC869', 'NGC5139', 'NGC3372', 'LMC', 'SMC', 'M27', 'M57', 'M81'];
const COLOR: Record<Group, string> = { iss: '#FFFFFF', planets: '#F2C879', stars: '#CFE0FF', cons: '#F6D696', deep: '#9CCBFF', saved: '#F2C879' };

interface Row { id: ObjId; group: Group; color: string; alt: number[]; peak: number; }

function load(): Group[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (Array.isArray(v)) return v.filter((g): g is Group => GROUPS.includes(g)); } catch { /* none */ } return ['planets', 'iss']; }

function compute(cat: Catalog, night: NightInfo, lat: number, lon: number, favs: ObjId[], fallback: number) {
  const from = night.sunset ? night.sunset.getTime() - 40 * MIN : fallback, to = night.sunrise && night.sunrise.getTime() > from ? night.sunrise.getTime() + 40 * MIN : from + 14 * HOUR;
  const n = Math.ceil((to - from) / STEP), times = Array.from({ length: n + 1 }, (_, k) => from + k * STEP);
  const mats = times.map(t => skyMatrix(new Date(t), lat, lon)), bodies = times.map(t => bodyStates(new Date(t), lat, lon));
  const sky = times.map(t => sunAltitude(new Date(t), lat, lon));
  const fixed = (ra: number, dec: number) => { const v = equToVec(ra, dec); return mats.map(m => altAzOf(mul(m, v)).alt); };
  const altOf = (id: ObjId): number[] | null => {
    if (id === 'moon' || id === 'sun' || id.startsWith('planet:')) return bodies.map((bs, k) => { const b = bs.find(x => x.id === id); return b ? altAzOf(mul(mats[k], equToVec(b.ra, b.dec))).alt : -90; });
    if (id.startsWith('con:')) { const c = cat.conById.get(id.slice(4)); return c ? fixed(...conCentre(c)) : null; }
    if (id.startsWith('star:')) { const i = cat.hipIndex.get(+id.slice(5)); return i === undefined ? null : fixed(cat.ra[i], cat.dec[i]); }
    if (id.startsWith('pat:')) { const a = asterismOf(id); if (!a) return null; const [ra, dec] = asterismCentre(cat, a); return fixed(ra, dec); }
    if (id.startsWith('dso:')) { const o = cat.dsoById.get(id.slice(4)); return o ? fixed(o.ra, o.dec) : null; }
    return null;
  };
  // Worth listing: up for at least an hour while the Sun is down.
  const night_ = (k: number) => sky[k] < -6;
  const make = (id: ObjId, group: Group, color: string, always = false): Row | null => {
    const alt = altOf(id); if (!alt) return null; const up = alt.filter((a, k) => a > 5 && night_(k)).length; if (!always && up * STEP < HOUR) return null;
    return { id, group, color, alt, peak: Math.max(...alt) };
  };
  const rows: Row[] = [];
  for (const [id, c] of PLANETS) { const r = make(id, 'planets', c); if (r) rows.push(r); }
  const stars = Object.entries(cat.starNames).filter(([, s]) => s.n).map(([h]) => ({ id: 'star:' + h, i: cat.hipIndex.get(+h) })).filter((s): s is { id: string; i: number } => s.i !== undefined && cat.mag[s.i] < 1.3).sort((a, b) => cat.mag[a.i] - cat.mag[b.i]);
  rows.push(...stars.map(s => make(s.id, 'stars', COLOR.stars)).filter((r): r is Row => !!r).slice(0, 8));
  rows.push(...CONS.map(c => make('con:' + c, 'cons', COLOR.cons)).filter((r): r is Row => !!r && r.peak > 25).sort((a, b) => b.peak - a.peak).slice(0, 8));
  rows.push(...DEEP.map(d => make('dso:' + d, 'deep', COLOR.deep)).filter((r): r is Row => !!r && r.peak > 20).slice(0, 8));
  // Saved objects always get their own row (even when not up tonight); it is hidden only while another group already shows them.
  for (const id of favs.slice(0, 16)) { const r = make(id, 'saved', COLOR.saved, true); if (r) rows.push(r); }
  return { from, to, sky, rows, step: (to - from) / n };
}

export function NightChart({ night, lat, lon, onPick }: { night: NightInfo; lat: number; lon: number; onPick: (id: ObjId, at: Date) => void }) {
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog) as Catalog, bodies = useApp(s => s.bodies), favs = useApp(s => s.favs), satV = useApp(s => s.satVersion);
  const [on, setOn] = useState<Group[]>(load);
  const toggle = (g: Group) => { const next = on.includes(g) ? on.filter(x => x !== g) : [...on, g]; setOn(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* not kept */ } };
  const key = night.sunset?.getTime() ?? 0;
  const { from, to, sky, rows, step } = useMemo(() => compute(cat, night, lat, lon, favs, Date.now()), [key, lat, lon, favs.join()]);   // eslint-disable-line react-hooks/exhaustive-deps
  const dir = isRtl() ? 'left' : 'right', pct = (t: number) => ((t - from) / (to - from)) * 100;
  const light = (a: number) => (a > 0 ? 'rgba(156,203,255,0.55)' : a > -6 ? 'rgba(242,170,110,0.45)' : a > -12 ? 'rgba(90,110,190,0.4)' : a > -18 ? 'rgba(40,55,120,0.45)' : 'rgba(28,36,78,0.95)');
  const ribbon = `linear-gradient(to ${dir}, ${sky.map((a, k) => `${light(a)} ${((k / (sky.length - 1)) * 100).toFixed(1)}%`).join(', ')})`;
  const ticks: number[] = []; for (let h = Math.ceil(from / (2 * HOUR)) * 2 * HOUR; h <= to; h += 2 * HOUR) ticks.push(h);
  const now = Date.now(), nowIn = now > from && now < to;
  const shown = rows.filter(r => on.includes(r.group) && !(r.group === 'saved' && rows.some(x => x !== r && x.id === r.id && on.includes(x.group))));
  // The space station: a short bright stroke for each pass that can be seen, from the moment it appears to when it is gone.
  const passes = useMemo(() => { try { return visiblePasses(ISS_ID, new Date(from), (to - from) / HOUR, lat, lon); } catch { return []; } }, [from, to, lat, lon, satV]);
  const glow = (r: Row) => `linear-gradient(to ${dir}, ${r.alt.map((a, k) => `${a > 0 ? r.color + Math.round(Math.min(1, 0.25 + 0.75 * a / Math.max(20, r.peak)) * 255).toString(16).padStart(2, '0') : 'transparent'} ${((k / (r.alt.length - 1)) * 100).toFixed(1)}%`).join(', ')})`;
  return (
    <div className="card padded night-chart">
      <div className="chips scroll nc-chips" role="group" aria-label={tt('chart.title')}>
        {GROUPS.map(g => <button key={g} className={'chip ' + (on.includes(g) ? 'on' : 'plain')} aria-pressed={on.includes(g)} onClick={() => toggle(g)}>{tt(`chart.g.${g}` as StringKey)}</button>)}
      </div>
      <div className="nc-head">
        <span className="nc-name" />
        <span className="nc-axis">
          <i className="nc-ribbon" style={{ background: ribbon }} />
          {ticks.map(h => <span key={h} className="nc-tick" style={{ insetInlineStart: `${pct(h)}%` }}>{new Date(h).getHours()}</span>)}
        </span>
      </div>
      {on.includes('iss') && <div className="nc-row nc-iss">
        <span className="nc-name"><i style={{ background: COLOR.iss }} />{tt('sat.iss')}</span>
        <span className="nc-track">
          <i className="nc-base" />
          {passes.length === 0 && <small className="nc-none">{tt('chart.noPass')}</small>}
          {passes.map(ps => <button key={ps.start.getTime()} className="nc-pass" style={{ insetInlineStart: `${pct(ps.start.getTime())}%`, width: `max(5px, ${pct(ps.end.getTime()) - pct(ps.start.getTime())}%)`, opacity: 0.55 + 0.45 * Math.min(1, ps.maxAlt / 60) }}
            onClick={() => onPick(ISS_ID, ps.peak)} aria-label={tt('chart.pass', { time: fmtTime(ps.start), alt: Math.round(ps.maxAlt) })}>
            <small>{fmtTime(ps.start)}</small></button>)}
          {nowIn && <i className="nc-now" style={{ insetInlineStart: `${pct(now)}%` }} />}
        </span>
      </div>}
      {shown.length === 0 && !on.includes('iss') && <p className="muted fine" style={{ margin: '6px 2px' }}>{tt('chart.empty')}</p>}
      {shown.map(r => {
        const name = nameOf(getObj(cat, r.id, bodies), lang), k0 = r.alt.findIndex(a => a > 0), k1 = r.alt.length - 1 - [...r.alt].reverse().findIndex(a => a > 0);
        const top = r.alt.indexOf(r.peak), rise = k0 > 0 ? from + k0 * step : null, set = k1 < r.alt.length - 1 ? from + k1 * step : null;
        return (
          <button key={r.group + r.id} className="nc-row" onClick={() => onPick(r.id, new Date(from + top * step))}
            aria-label={[name, rise && tt('chart.rises', { time: fmtTime(new Date(rise)) }), set && tt('chart.sets', { time: fmtTime(new Date(set)) })].filter(Boolean).join(', ')}>
            <span className="nc-name"><i style={{ background: r.color }} />{name}</span>
            <span className="nc-track">
              <i className="nc-base" />
              <em style={{ background: glow(r) }} />
              {r.peak > 0 && <b className="nc-peak" style={{ insetInlineStart: `${pct(from + top * step)}%`, background: r.color }} />}
              {rise && <small style={{ insetInlineStart: `${pct(rise)}%` }}>{fmtTime(new Date(rise))}</small>}
              {set && <small className="end" style={{ insetInlineEnd: `${100 - pct(set)}%` }}>{fmtTime(new Date(set))}</small>}
              {nowIn && <i className="nc-now" style={{ insetInlineStart: `${pct(now)}%` }} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
