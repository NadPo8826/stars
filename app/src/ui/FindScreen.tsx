// Find: search everything in the catalogue, or browse what is above you right now.
import { asterismLines, asterismOf } from '../core/asterisms';
import { memo, useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react';
import { altAzOf, BODY_IDS, equToVec, moonPhaseAngle, type Vec3 } from '../core/astro';
import { getObj, nameOf, searchObjects, type Catalog } from '../core/catalog';
import { simNow, useApp, push } from '../core/store';
import { compassShort, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { ISS_ID, satCount, satInfo, satList, satellitesNow } from '../core/satellites';
import { isSmallBody, smallBodiesNow, smallCount } from '../core/smallbodies';
import type { Constellation, ObjId, SkyObj } from '../core/types';
import { givenNames, hiddenHint, objInfo, satLabel, showInSky, useTick, type ObjInfo } from './common';
import { Icon } from './icons';
import { ObjPicture } from './Pictures';
import { MoonDisc } from './TonightScreen';

type Cat = 'up' | 'planets' | 'constellations' | 'stars' | 'deepsky' | 'small' | 'satellites';
const CATS: [Cat, StringKey][] = [['up', 'find.upNow'], ['planets', 'find.planets'], ['constellations', 'find.constellations'], ['stars', 'find.stars'], ['deepsky', 'find.deepsky'], ['small', 'find.small'], ['satellites', 'find.satellites']];
const SHOWPIECES: ObjId[] = ['dso:M31', 'dso:M42', 'dso:M45'];
const infos = (ids: ObjId[]) => ids.map(id => objInfo(id)).filter((x): x is ObjInfo => !!x);

/** Every star that has a proper name, brightest first. */
function namedStars(cat: Catalog): ObjId[] {
  const mag = (hip: string) => cat.mag[cat.hipIndex.get(+hip)!];
  return Object.keys(cat.starNames).filter(h => cat.starNames[h].n && cat.hipIndex.has(+h)).sort((a, b) => mag(a) - mag(b)).map(h => 'star:' + h);
}

type Rating = 'sunWarning' | 'good' | 'low' | 'faint' | 'day' | 'shadow';
type Result = ObjInfo & { rating?: Rating };

/** Estimate for a clear sky. Low altitude increases extinction, and diffuse targets need darker skies. */
function viewing(info: ObjInfo, sunAlt: number, sunlit: boolean) {
  const { obj, alt } = info;
  const nightOnly = obj.kind !== 'moon' && obj.kind !== 'sun';
  const daylight = nightOnly && sunAlt > (obj.mag < 2 ? -6 : -12);
  const rising = Math.max(0, 25 - alt) / 25;
  const mag = obj.id === ISS_ID ? -3.5 : obj.mag;
  const score = Math.max(-4, mag) + rising * 4 + (obj.kind === 'dso' ? 2 : 0)
    + (daylight ? 12 : 0) + (sunlit ? 0 : 30);
  const rating: Rating = obj.kind === 'sun' ? 'sunWarning' : !sunlit ? 'shadow' : daylight ? 'day' : alt < 12 ? 'low'
    : mag > 4 || obj.kind === 'dso' ? 'faint' : 'good';
  return { score, result: { ...info, rating } };
}

function upNow(stars: ObjId[]): Result[] {
  const s = useApp.getState(), bodies = infos(BODY_IDS);
  const sunAlt = bodies.find(o => o.obj.id === 'sun')?.alt ?? -90;
  const out = bodies.filter(o => o.up && o.obj.id !== 'planet:pluto');
  const iss = satCount() > 0 ? satInfo(ISS_ID, new Date(simNow()), s.location.lat, s.location.lon) : null;
  const station = iss && iss.alt > 0 ? objInfo(ISS_ID) : null;
  if (station) out.push(station);
  let n = 0;
  for (const id of stars.slice(0, 80)) { const info = objInfo(id); if (info?.up) { out.push(info); if (++n >= 12) break; } }
  out.push(...infos(SHOWPIECES).filter(o => o.up));
  return out.map(o => viewing(o, sunAlt, o !== station || !!iss?.sunlit))
    .sort((a, b) => a.score - b.score).map(x => x.result);
}

/** Satellites overhead: the Space Station first, then sunlit ones, highest first. */
function satsNow(): ObjInfo[] {
  const s = useApp.getState(), kindLine = t('kind.satellite');
  return satellitesNow(new Date(simNow()), s.location.lat, s.location.lon, satLabel)
    .sort((a, b) => +(b.id === ISS_ID) - +(a.id === ISS_ID) || +b.sunlit - +a.sunlit || b.alt - a.alt).slice(0, 20)
    .map((x): ObjInfo => ({ obj: { id: x.id, kind: 'satellite', ra: 0, dec: 0, mag: 0, names: { en: x.name } }, name: x.name, realName: x.name, kindLine, ...altAzOf(x.dir), up: true }));
}

// ---- the small picture at the start of each row
interface Figure { d: string; dots: [number, number][]; }
const figures = new Map<string, Figure>();
/** A constellation's own stick figure, shrunk to fit the row icon: north up, east to the left, as it appears in the sky. */
function figureOf(c: Constellation): Figure {
  const hit = figures.get(c.id); if (hit) return hit;
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v: Vec3): Vec3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const lines = c.lines.map(l => { const o: Vec3[] = []; for (let i = 0; i + 1 < l.length; i += 2) o.push(equToVec(l[i], l[i + 1])); return o; }), all = lines.flat();
  const mid = unit(all.reduce<Vec3>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]));
  const north = unit([-mid[2] * mid[0], -mid[2] * mid[1], 1 - mid[2] * mid[2]]), east: Vec3 = [north[1] * mid[2] - north[2] * mid[1], north[2] * mid[0] - north[0] * mid[2], north[0] * mid[1] - north[1] * mid[0]];
  const flat = lines.map(l => l.map((v): [number, number] => [-dot(v, east), -dot(v, north)])), xs = flat.flat().map(p => p[0]), ys = flat.flat().map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = 22 / Math.max(x1 - x0, y1 - y0, 1e-6);
  const px = (p: [number, number]): [number, number] => [+(18 + (p[0] - (x0 + x1) / 2) * k).toFixed(1), +(18 + (p[1] - (y0 + y1) / 2) * k).toFixed(1)];
  const pts = flat.map(l => l.map(px)), seen = new Map<string, [number, number]>(); pts.flat().forEach(p => seen.set(p.join(), p));
  const fig = { d: pts.map(l => 'M' + l.map(p => p.join(' ')).join('L')).join(''), dots: [...seen.values()] };
  figures.set(c.id, fig); return fig;
}

const dots = (pts: [number, number, number][], fill = '#CFE0FF') => pts.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={fill} />);
const DSO: Record<NonNullable<SkyObj['dsoKind']>, ReactNode> = {
  galaxy: <><ellipse cx="18" cy="18" rx="12.5" ry="5" transform="rotate(-28 18 18)" fill="#CFE0FF" fillOpacity="0.28" /><ellipse cx="18" cy="18" rx="7" ry="2.6" transform="rotate(-28 18 18)" fill="#CFE0FF" fillOpacity="0.5" /><circle cx="18" cy="18" r="2" fill="#EEF2FF" /></>,
  openCluster: dots([[13, 15, 2], [19, 12, 1.6], [22, 17, 2], [17, 20, 1.5], [24, 23, 1.6], [12, 22, 1.2]]),
  globular: <><circle cx="18" cy="18" r="9" fill="#CFE0FF" fillOpacity="0.16" /><circle cx="18" cy="18" r="5" fill="#CFE0FF" fillOpacity="0.3" />{dots([[18, 18, 2], [14.5, 16, 1], [21, 15, 1], [21.5, 20.5, 1.1], [15.5, 21.5, 1], [18, 12.5, 0.8], [11.5, 19.5, 0.8], [24.5, 17.5, 0.8], [18.5, 24.5, 0.8]])}</>,
  nebula: <><circle cx="15" cy="17" r="7" fill="#E7A0C0" fillOpacity="0.3" /><circle cx="21.5" cy="15" r="6" fill="#B9A3F2" fillOpacity="0.3" /><circle cx="19.5" cy="21.5" r="6" fill="#E7A0C0" fillOpacity="0.26" />{dots([[17, 17, 1.2], [21, 19, 1], [19, 14, 0.8]], '#EEF2FF')}</>,
  planetaryNebula: <><circle cx="18" cy="18" r="7" fill="none" stroke="#8FE0D2" strokeOpacity="0.7" strokeWidth="3.4" /><circle cx="18" cy="18" r="1.4" fill="#EEF2FF" /></>,
  supernovaRemnant: <><path d="M9.5 20c1-6 6-10 11.5-9M26.5 15c1.5 5.5-2 11-8 11.5M13 23.5c2 1.5 4.5 1.5 6 .5M17 14.5c2.5-.5 5 .5 6 2.5" fill="none" stroke="#F0A6A0" strokeOpacity="0.85" strokeWidth="1.5" strokeLinecap="round" /><circle cx="18" cy="18.5" r="1.2" fill="#EEF2FF" /></>,
};
const Svg = ({ halo, children }: { halo?: string; children: ReactNode }) => (
  <svg className="glyph" aria-hidden="true" width="36" height="36" viewBox="0 0 36 36">{halo && <circle cx="18" cy="18" r="17" fill={halo} />}{children}</svg>
);

/** A portrait or a schematic for each type of search result. */
function Glyph({ obj }: { obj: SkyObj }) {
  const s = useApp.getState();
  switch (obj.kind) {
    case 'star': case 'planet': case 'sun':
      return <span className="glyph result-photo"><ObjPicture id={obj.id} /></span>;
    case 'moon': return <MoonDisc size={36} lit={s.bodies.find(b => b.id === 'moon')?.phase ?? 0.5} waxing={moonPhaseAngle(new Date(simNow())) < 180} south={s.location.lat < 0} />;
    case 'constellation': {
      const c = s.catalog?.conById.get(obj.id.slice(4)), f = c && c.lines.length ? figureOf(c) : { d: '', dots: [] };
      return <Svg halo="rgba(242,200,121,0.1)"><path d={f.d} fill="none" stroke="#F2C879" strokeWidth="1.1" strokeLinejoin="round" strokeLinecap="round" />{f.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={f.dots.length > 16 ? 1 : 1.4} fill="#F6D696" />)}</Svg>;
    }
    case 'asterism': {
      const a = asterismOf(obj.id), f = a && s.catalog ? figureOf({ id: obj.id, lines: asterismLines(s.catalog, a) } as Constellation) : { d: '', dots: [] };
      return <Svg halo="rgba(150,222,255,0.1)"><path d={f.d} fill="none" stroke="#96DEFF" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round" />{f.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.6} fill="#CFEFFF" />)}</Svg>;
    }
    case 'dso': return <Svg halo="rgba(156,203,255,0.1)">{DSO[obj.dsoKind ?? 'nebula']}</Svg>;
    case 'comet': return <Svg halo="rgba(176,236,255,0.1)"><path d="M22 14L9 27M24.5 18.5L14 29M17.5 11.5L7 22" stroke="#B0ECFF" strokeWidth="1.5" strokeLinecap="round" opacity="0.75" /><circle cx="24" cy="12" r="4" fill="#D6F6FF" /></Svg>;
    case 'asteroid': return <Svg halo="rgba(236,220,176,0.1)"><path d="M12 11l8-3 7 5 2 8-6 7-9 1-5-7z" fill="#B9A67A" stroke="#ECDCB0" strokeWidth="1.2" strokeLinejoin="round" /><circle cx="16" cy="16" r="1.6" fill="#8C7B55" /><circle cx="22" cy="21" r="2" fill="#8C7B55" /></Svg>;
    case 'shower': return <Svg halo="rgba(186,244,214,0.1)"><path d="M18 6v6M18 24v6M6 18h6M24 18h6M9.5 9.5l4 4M22.5 22.5l4 4M9.5 26.5l4-4M22.5 13.5l4-4" stroke="#BAF4D6" strokeWidth="1.5" strokeLinecap="round" /></Svg>;
    default: return <Svg halo="rgba(156,203,255,0.1)"><path d="M8 18h20M13 13h10v10H13zM6 15v6M30 15v6" fill="none" stroke="#9CCBFF" strokeWidth="1.6" strokeLinecap="round" /></Svg>;
  }
}

/** Other things people call the Space Station, in the languages the app speaks. */
const ISS_ALIASES = ['iss', 'international space station', 'space station', 'תחנת החלל הבינלאומית', 'תחנת החלל', 'תחנת חלל'];
/** Satellites whose name matches the search, the Space Station first. They are listed even while below the horizon. */
function satHits(query: string): ObjInfo[] {
  const q = query.toLowerCase().trim(); if (q.length < 2 || !satCount()) return [];
  const issHit = ISS_ALIASES.some(a => a.includes(q) || q.includes(a));
  const ids = satList().filter(s => s.id === ISS_ID ? issHit || s.name.toLowerCase().includes(q) : s.name.toLowerCase().includes(q)).sort((a, b) => +(b.id === ISS_ID) - +(a.id === ISS_ID)).slice(0, 8).map(s => s.id);
  return ids.map(id => objInfo(id)).filter((x): x is ObjInfo => !!x);
}

/** Comets and asteroids whose name matches the search. */
function smallHits(query: string): ObjInfo[] {
  const q = query.toLowerCase().trim(); if (q.length < 2 || !smallCount()) return [];
  return smallBodiesNow(new Date(simNow())).filter(m => m.name.toLowerCase().includes(q)).sort((a, b) => a.mag - b.mag).slice(0, 8).map(m => objInfo(m.id)).filter((x): x is ObjInfo => !!x);
}

function Altitude({ info }: { info: Result }) {
  const a = info.alt * Math.PI / 180;
  return <span className={'altitude ' + (info.rating ?? '')}>
    {info.rating && <span>{t(`find.${info.rating}`)}</span>}
    <svg viewBox="0 0 64 32" width="56" aria-hidden="true">
      <path d="M3 29H61 M6 29A26 26 0 0 1 58 29" stroke="currentColor" opacity=".45" fill="none" />
      <path d={`M32 29l${26 * Math.cos(a)} ${-26 * Math.sin(a)}`} stroke="currentColor" />
      <circle cx={32 + 26 * Math.cos(a)} cy={29 - 26 * Math.sin(a)} r="3" fill="currentColor" />
    </svg>
    <span className="num" aria-label={t('sky.up', { alt: Math.round(info.alt) })}>{compassShort(info.az)} · <bdi>{Math.round(info.alt)}°</bdi></span>
  </span>;
}

function Row({ info }: { info: Result }) {
  // Below the horizon too: the sky turns to where the object is (under the ground) and says when it will be up.
  const id = info.obj.id, go = () => showInSky(id), about = () => push({ name: 'object', id });
  // Comets, asteroids and meteor showers have no page of their own.
  const hasPage = !isSmallBody(id) && !id.startsWith('shower:');
  return (
    <div className={'item split' + (info.up ? '' : ' below')}>
      <button className="rowhit" onClick={go}>
        <Glyph obj={info.obj} />
        <span className="grow"><span className="t">{info.name}</span><span className="s">{info.kindLine}</span></span>
        {info.up ? <Altitude info={info} /> : <span className="end num">{hiddenHint(info)}</span>}
      </button>
      {hasPage && <button className="bell" aria-label={t('obj.details')} onClick={about}><Icon name="info" size={20} /></button>}
    </div>
  );
}
/** Memoized so that typing in the search field does not redraw a long list whose rows have not changed. */
const List = memo(function List({ rows }: { rows: Result[] }) {
  return <div className="results">{rows.map(r => <Row key={r.obj.id} info={r} />)}</div>;
});

export function FindScreen() {
  const tt = useT(), cat = useApp(s => s.catalog)!, lang = useApp(s => s.lang), satV = useApp(s => s.satVersion), tick = useTick(3000);
  const [q, setQ] = useState(''), [picked, setPicked] = useState<Cat>('up'), input = useRef<HTMLInputElement>(null);
  const query = useDeferredValue(q).trim(), hasSats = satCount() > 0, category: Cat = picked === 'satellites' && !hasSats ? 'up' : picked;

  // Which objects each category lists never changes; where they are in the sky does, so that part is redone on every tick.
  const lists = useMemo(() => {
    const stars = namedStars(cat), cons = cat.constellations.map(c => ({ id: 'con:' + c.id, name: nameOf(getObj(cat, 'con:' + c.id), lang) }));
    return {
      stars,
      constellations: cons.sort((a, b) => a.name.localeCompare(b.name, lang)).map(c => c.id),
      deepsky: [...cat.dsos].sort((a, b) => a.mag - b.mag).slice(0, 50).map(o => 'dso:' + o.id),
    };
  }, [cat, lang]);
  const matches = useMemo(() => {
    if (query) return [...smallHits(query), ...satHits(query), ...infos(searchObjects(cat, query, lang, 30, givenNames()).map(h => h.id))];
    switch (category) {
      case 'up': return upNow(lists.stars);
      case 'planets': return infos(BODY_IDS);
      case 'constellations': return infos(lists.constellations);
      case 'stars': return infos(lists.stars.slice(0, 40));
      case 'deepsky': return infos(lists.deepsky);
      case 'small': return smallBodiesNow(new Date(simNow())).filter(m => m.comet ? m.mag < 13 : m.mag < 10.5).sort((a, b) => +b.comet - +a.comet || a.mag - b.mag).map(m => objInfo(m.id)).filter((x): x is ObjInfo => !!x);
      case 'satellites': return satsNow();
    }
  }, [cat, lang, lists, query, category, tick, satV]);

  // Keep the same indicators in a typed search without disturbing relevance order.
  const rows = useMemo(() => {
    if (!query && category === 'up') return matches;
    const sunAlt = objInfo('sun')?.alt ?? -90;
    return matches.map(info => info.up && ['star', 'planet', 'moon', 'sun', 'dso'].includes(info.obj.kind)
      ? viewing(info, sunAlt, true).result : info);
  }, [matches, query, category]);

  return (
    <div className="screen">
      <div className="screen-in find-page">
        <h1 style={{ marginInline: 6 }}>{tt('find.title')}</h1>
        <div className="search glass find-search">
          <span className="muted" style={{ display: 'inline-flex' }}><Icon name="find" size={18} /></span>
          <label htmlFor="find-q" className="vh">{tt('find.title')}</label>
          <input id="find-q" ref={input} type="search" placeholder={tt('find.placeholder')} value={q} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
            onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          {q && <button type="button" className="round" aria-label={tt('common.cancel')} onClick={() => { setQ(''); input.current?.focus(); }}><Icon name="close" size={16} /></button>}
        </div>

        {query && !hasSats && ISS_ALIASES.some(al => al.includes(query.toLowerCase()) || query.toLowerCase().includes(al)) && query.length > 1 && <p className="muted" role="status" style={{ marginInline: 6 }}>{tt('sat.offline')}</p>}
        {query ? (rows.length ? <List rows={rows} /> : <p className="muted" role="status" style={{ marginInline: 6 }}>{tt('find.empty')}</p>) : <>
          <div className="chips">
            {CATS.filter(([id]) => (id !== 'satellites' || hasSats) && (id !== 'small' || smallCount() > 0)).map(([id, key]) => (
              <button key={id} className={'chip ' + (id === category ? 'on' : 'plain')} aria-pressed={id === category} onClick={() => setPicked(id)}>{tt(key)}</button>))}
          </div>
          {category === 'up' && <div className="label" role="heading" aria-level={2}>{tt('find.brightest')}</div>}
          {rows.length > 0 && <List rows={rows} />}
        </>}
      </div>
    </div>
  );
}
