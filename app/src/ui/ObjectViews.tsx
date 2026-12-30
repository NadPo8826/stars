import { Sighting } from './Sighting';
// What you see when you tap something: a compact card over the sky, and the full encyclopedia page.
import { asterismOf } from '../core/asterisms';
import { useEffect, useMemo, useState } from 'react';
import { getArticle, imageUrl, starFacts, type ArticleResult, type StarFacts } from '../core/content';
import { assetUrl, getObj, nameOf } from '../core/catalog';
import { bvToClass, moonPhaseAngle, jupiterMoons } from '../core/astro';
import { addRecent, openFlight, pop, push, select, simNow, toast, toggleFav, useApp } from '../core/store';
import { fmtNum, fmtSmart, fmtTime, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { PLANETS, SUN } from '../data/planets';
import { buyEntryKey, canBuy } from '../core/naming';
import { nameRegistry, publicNamesOn } from '../core/registry';
import { satInfo } from '../core/satellites';
import { can, openPaywall, useEntitlements, withFeature } from '../core/entitlements';
import type { ObjId, SkyObj } from '../core/types';
import { BackButton, Chevron, DrawerGrip, drawerClass, Fit, useDrawer, fmtAlt, fmtDir, fmtMag, daylightHint, hiddenHint, orbStyle, showInSky, statusText, useObjInfo, useRiseSet } from './common';
import { hasWhen } from './WhenScreen';
import { Icon } from './icons';
import { ConFigure, DsoPortrait, photoCredit, StarPortrait, usePhotos } from './Pictures';
import { perihelionDate, smallBody, smallInfo } from '../core/smallbodies';
import { saturnMoons, type PlanetMoon } from '../core/moons';
import { getAbout, type About } from '../core/content';
import { mythsFor, useMyths } from './LearnScreens';
import { NightBar } from './NightBar';
import { Hero3D, Open3DButton } from './Object3DView';
import { GalleryStrip } from './Gallery';
import { has3d } from '../core/model3d';
import { guideByPhone } from './SkyView';
import { nextFact } from '../data/facts';

const LIGHT_MIN_PER_AU = 8.3168;
/** Colour of the placeholder disc shown until (or instead of) a photo, as a star-like colour index. */
const FALLBACK_BV: Record<string, number> = { sun: 0.65, moon: 0.45, 'planet:mercury': 0.6, 'planet:venus': 0.7, 'planet:mars': 1.6, 'planet:jupiter': 0.85, 'planet:saturn': 0.95, 'planet:uranus': -0.1, 'planet:neptune': -0.3 };
const MOON_KEYS = ['new', 'waxingCrescent', 'firstQuarter', 'waxingGibbous', 'full', 'waningGibbous', 'lastQuarter', 'waningCrescent'] as const;
export const moonPhaseName = (date: Date) => t(`moon.${MOON_KEYS[Math.round(moonPhaseAngle(date) / 45) % 8]}` as StringKey);

function useStarFacts(id: ObjId | null) {
  const [f, set] = useState<StarFacts | null>(null);
  useEffect(() => { set(null); if (id?.startsWith('star:')) { let live = true; void starFacts(id).then(x => live && set(x)); return () => { live = false; }; } }, [id]);
  return f;
}

/** The fourth tile: how far away the object is, in the most natural unit. */
function distanceTile(obj: SkyObj, facts: StarFacts | null, inAu = false): { v: string; k: string } | null {
  const b = useApp.getState().bodies.find(x => x.id === obj.id);
  if (obj.kind === 'moon' && b) return { v: t('u.km', { n: fmtNum(Math.round(b.distAu * 149597870.7 / 1000) * 1000) }), k: t('obj.distance') };
  if (b && inAu) return { v: t('u.au', { n: fmtNum(b.distAu, 2) }), k: t('obj.distance') };
  if (b) { const m = b.distAu * LIGHT_MIN_PER_AU; return { v: t('u.min', { n: fmtNum(m, m < 10 ? 1 : 0) }), k: t('obj.lightTime') }; }
  if (facts?.distLy) return { v: fmtSmart(facts.distLy), k: t('u.ly', { n: '' }).trim() };
  return null;
}

/** Heart toggle that keeps an object in the Saved tab. */
export function FavButton({ id, glass = false }: { id: ObjId; glass?: boolean }) {
  const tt = useT(), on = useApp(s => s.favs.includes(id));
  return <button className={'round' + (glass ? ' glass' : '')} aria-pressed={on} aria-label={on ? tt('obj.unfav') : tt('obj.fav')} onClick={() => toggleFav(id)}
    style={{ background: glass ? undefined : 'var(--tile)', color: on ? 'var(--gold)' : undefined }}><Icon name="heart" size={18} solid={on} /></button>;
}

/** The public name someone else gave this star, with a way to report it. Nothing while public names are switched
 *  off (see core/registry.ts), and nothing when the public name is the user's own: then it is already the title. */
function PublicNameLine({ id }: { id: ObjId }) {
  const tt = useT(), pn = useApp(s => s.publicNames[id]), own = useApp(s => s.gifts.some(g => g.obj === id && g.scope === 'public' && !g.received)), [asking, setAsking] = useState(false);
  if (!pn || own || !publicNamesOn()) return null;
  const send = () => { setAsking(false); void nameRegistry().report(id).then(() => toast(tt('pub.reported')), () => toast(tt('pub.offline'))); };
  return (
    <div className="pubname">
      <span><Icon name="sky" size={15} /><b><bdi>{pn.name}</bdi></b><i>{tt('pub.label')}</i></span>
      {asking ? <span>{tt('pub.reportAsk')}<button className="link" onClick={send}>{tt('pub.reportSend')}</button><button className="link" onClick={() => setAsking(false)}>{tt('common.cancel')}</button></span>
        : <button className="link" onClick={() => setAsking(true)}>{tt('pub.report')}</button>}
    </div>);
}

/** Compact card for the selected object, sitting above the dock. */
export function ObjectSheet() {
  const mine = useApp(s => s.gifts.find(g => g.obj === s.selected));
  const tt = useT(), id = useApp(s => s.selected), info = useObjInfo(id), rs = useRiseSet(info?.obj ?? null), facts = useStarFacts(id);
  // Stories told about this object (Orion, the Pleiades...): the card links straight to them.
  const lang = useApp(st => st.lang), myths = mythsFor(useMyths(lang), id, info?.obj.con).slice(0, 2);
  // One short fact, a different one each time the card opens.
  const fact = useMemo(() => { const a = id ? asterismOf(id) : undefined; return a ? (lang === 'he' ? a.about.he : a.about.en) : id ? nextFact(id, lang) : null; }, [id, lang]);
  // Each object opens folded: the sky stays in view, and the details are one tap or swipe away.
  const d = useDrawer(true);
  useEffect(() => d.setFolded(true), [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!id || !info) return null;
  const { obj } = info, isSat = obj.kind === 'satellite', sat = isSat ? satInfo(id, new Date(simNow()), useApp.getState().location.lat, useApp.getState().location.lon) : null;
  const isShower = obj.kind === 'shower', small = obj.kind === 'comet' || obj.kind === 'asteroid' ? smallInfo(id, new Date(simNow())) : null, minor = isSat || isShower || !!small, smallOrbit = small ? smallBody(id) : null;
  const pat = obj.kind === 'asterism', dist = minor || pat ? null : distanceTile(obj, facts), isCon = obj.kind === 'constellation' || pat;
  const hidden = hiddenHint(info, isSat ? undefined : rs), byDay = hidden ? null : daylightHint(info);
  return (
    <section className={'sheet glass' + drawerClass(d)} aria-label={info.name}>
      <DrawerGrip d={d} />
      {!hidden && id!=="sun" && <Sighting key={id}/>}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div className="eyebrow plain">{info.kindLine}</div>
          <h2>{info.name}</h2>
          <PublicNameLine id={id} />
        </div>
        <div className="row-gap">
          {canBuy(obj) && (mine
            ? <button className="chip plain buy" onClick={() => push({ name: 'gift', gid: mine.gid })}><Icon name="sky" size={16} />{tt('gift.view')}</button>
            : <button className="chip plain buy" onClick={() => push({ name: 'buy', id })}><Icon name="sky" size={16} />{tt('buy.short')}</button>)}
          {!minor && <FavButton id={id} />}
          <button className="round" aria-label={tt('common.close')} onClick={() => select(null)} style={{ background: 'var(--tile)' }}><Icon name="close" size={16} /></button></div>
      </div>
      {fact && <p className="fact">{fact}</p>}
      <div className={'tiles' + (dist || sat || small ? '' : isCon ? ' three' : ' three')}>
        {small && <div className="tile"><Fit>{fmtMag(small.mag)}</Fit><span>{tt('obj.magnitude')}</span></div>}
        {!isCon && !minor && <div className="tile"><Fit>{fmtMag(obj.mag)}</Fit><span>{tt('obj.magnitude')}</span></div>}
        <div className="tile"><Fit>{fmtAlt(info.alt)}</Fit><span>{tt('obj.altitude')}</span></div>
        <div className="tile"><Fit>{fmtDir(info.az)}</Fit><span>{tt('obj.direction')}</span></div>
        {dist && <div className="tile"><Fit>{dist.v}</Fit><span>{dist.k}</span></div>}
        {small && <div className="tile"><Fit>{tt('small.mkm', { n: fmtNum(Math.round(small.earthAu * 149.6)) })}</Fit><span>{tt('small.fromEarth')}</span></div>}
        {sat && <div className="tile"><Fit>{tt('u.km', { n: fmtNum(Math.round(sat.heightKm)) })}</Fit><span>{tt('sat.height')}</span></div>}
        {sat && <div className="tile"><Fit>{tt('d3.kmh', { n: fmtNum(Math.round(sat.speedKms * 36) * 100) })}</Fit><span>{tt('sat.speed')}</span></div>}
        {isCon && <div className="tile"><b style={{ fontSize: 13.5, lineHeight: 1.2, whiteSpace: 'normal', textAlign: 'center' }}>{info.up ? tt('obj.upNow') : tt('obj.belowNow')}</b><span>{pat ? (obj.con ? nameOf(getObj(useApp.getState().catalog!, 'con:' + obj.con), lang) : '') : obj.names.la}</span></div>}
      </div>
      {/* Where there is no night to describe (the Sun, the polar day), the plain rise and set times stand in. */}
      {!minor && !rs?.neverUp && <NightBar obj={obj} compact fallback={rs && !rs.alwaysUp ? <div className="times num"><span>{tt('obj.rises')} <b>{fmtTime(rs.rise)}</b></span><span>{tt('obj.highest')} <b>{fmtTime(rs.transit)}</b></span><span>{tt('obj.sets')} <b>{fmtTime(rs.set)}</b></span></div> : null} />}
      {minor && rs && !rs.alwaysUp && !rs.neverUp && (
        <div className="times num"><span>{tt('obj.rises')} <b>{fmtTime(rs.rise)}</b></span><span>{tt('obj.highest')} <b>{fmtTime(rs.transit)}</b></span><span>{tt('obj.sets')} <b>{fmtTime(rs.set)}</b></span></div>
      )}
      {rs?.alwaysUp && <div className="times"><span>{tt('obj.alwaysUp')}</span></div>}
      {rs?.neverUp && <div className="times"><span>{tt('obj.neverUp')}</span></div>}
      {sat && <div className="times"><span>{sat.sunlit ? tt('sat.visible') : tt('sat.shadow')}</span></div>}
      {small && <div className="times"><span style={{ whiteSpace: 'normal' }}>{small.comet && smallOrbit ? tt('small.cometNote', { date: new Intl.DateTimeFormat(useApp.getState().lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(perihelionDate(smallOrbit)) }) : tt('small.asteroidNote')}{' '}{small.mag > 6.5 ? tt(small.mag > 9.5 ? 'obj.telescope' : 'obj.binoculars') : ''}</span></div>}
      {isShower && <div className="times"><span style={{ whiteSpace: 'normal' }}>{tt('shower.tip')}</span></div>}
      {id === 'planet:jupiter' && <MoonsStrip planet="jupiter" compact />}
      {id === 'planet:saturn' && <MoonsStrip planet="saturn" compact />}
      {myths.map(({ m, via }) => <button key={m.id} className="mythlink" onClick={() => push({ name: 'myth', id: m.id })}><Icon name="book" size={16} /><span><small>{tt(via ? 'obj.mythCon' : 'obj.myth')}</small>{m.title}</span><Icon name="fwd" size={16} flip={document.documentElement.dir === 'rtl'} /></button>)}
      {hidden && (hasWhen(obj)
        ? <button className="times below whenlink" onClick={() => push({ name: 'when', id })}><span><Icon name="clock" size={14} /> {tt('obj.belowNow')}{hidden !== tt('obj.belowNow') && <> · {hidden}</>}</span><Icon name="fwd" size={14} flip={document.documentElement.dir === 'rtl'} /></button>
        : <div className="times below"><span><Icon name="clock" size={14} /> {tt('obj.belowNow')}{hidden !== tt('obj.belowNow') && <> · {hidden}</>}</span></div>)}
      {!hidden && byDay && hasWhen(obj) && <button className="times below whenlink" onClick={() => push({ name: 'when', id })}><span><Icon name="sun" size={14} /> {tt('obj.dayNow')}{byDay !== tt('obj.belowNow') && <> · {byDay}</>}</span><Icon name="fwd" size={14} flip={document.documentElement.dir === 'rtl'} /></button>}
      <div className={'actions drawer-keep' + (has3d(id) && (!minor || isSat) ? ' three' : '')}>
        <button className="primary" onClick={() => void guideByPhone(id)}><Icon name="go" size={18} />{tt('obj.guide')}</button>
        {isSat && <button className="secondary" onClick={() => push({ name: 'when', id })}>{tt('when.passesShort')}</button>}
        {!minor && <button className="secondary" onClick={() => push({ name: 'object', id })}>{!has3d(id) && <Icon name="info" size={18} />}{tt('obj.details')}</button>}
        {has3d(id) && <Open3DButton id={id} />}
        {(id === 'sun' || id === 'moon' || id.startsWith('star:') || (id.startsWith('planet:') && id !== 'planet:pluto')) && <button className="secondary d3-btn fl-btn" aria-label={tt('fly.toName', { name: info.name })} onClick={() => openFlight(id)}><Icon name="rocket" size={20} /></button>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
type Row = { k: string; v: string; sub?: string };
const days = (d: number) => d < 800 ? t('u.days', { n: fmtSmart(d) }) : t('u.years', { n: fmtNum(d / 365.25, 2) });
const hours = (h: number) => h < 100 ? t('u.hours', { n: fmtSmart(h) }) : t('u.days', { n: fmtSmart(h / 24) });
const mkm = (m: number) => m < 1 ? t('u.km', { n: fmtNum(m * 1e6) }) : m < 1000 ? t('u.mkm', { n: fmtSmart(m) }) : t('u.bkm', { n: fmtNum(m / 1000, 2) });
const gases = (g: [string, number][]) => g.map(([k, p]) => `${t(`gas.${k}` as StringKey)} ${fmtSmart(p)}%`).join(' · ');

function planetTabs(id: ObjId): { key: StringKey; rows: Row[] }[] | null {
  const p = PLANETS[id]; if (!p) return null; const moon = id === 'moon';
  return [
    { key: 'tab.orbit', rows: [
      { k: moon ? t('obj.distance') : t('p.distSun'), v: mkm(p.orbit.aMkm), sub: moon ? undefined : t('u.au', { n: fmtNum(p.orbit.au, 2) }) },
      { k: t('p.perihelion'), v: mkm(p.orbit.periMkm) }, { k: t('p.aphelion'), v: mkm(p.orbit.aphMkm) },
      { k: t('p.period'), v: days(p.orbit.periodDays) }, { k: t('p.ecc'), v: fmtNum(p.orbit.ecc, 3) }, { k: t('p.incl'), v: t('u.deg', { n: fmtNum(p.orbit.incl, 2) }) }].filter(r => !(moon && (r.k === t('p.perihelion') || r.k === t('p.aphelion')))) },
    { key: 'tab.body', rows: [
      { k: t('p.diameter'), v: t('u.km', { n: fmtNum(p.body.diameterKm) }), sub: t('u.earths', { n: fmtNum(p.body.diameterKm / 12756, 2) }) },
      { k: t('p.mass'), v: t('u.earths', { n: fmtSmart(p.body.massE) }) }, { k: t('p.gravity'), v: t('u.earths', { n: fmtNum(p.body.gravityG, 2) }) },
      { k: t('p.day'), v: hours(p.body.dayHours) }, { k: t('p.tilt'), v: t('u.deg', { n: fmtNum(p.body.tilt, 1) }) },
      ...(moon ? [] : [{ k: t('p.moons'), v: fmtNum(p.body.moons) }]),
      { k: t('p.temp'), v: t('u.c', { n: fmtNum(p.body.tempC).replace('-', '−') }) }, { k: t('p.escape'), v: t('u.kms', { n: fmtNum(p.body.escape, 1) }) }, { k: t('p.density'), v: t('u.gcm3', { n: fmtNum(p.body.density, 2) }) }] },
    { key: 'tab.atmo', rows: p.atmo.gases.length ? [
      { k: t('p.composition'), v: gases(p.atmo.gases) },
      ...(p.atmo.pressure != null ? [{ k: t('p.pressure'), v: t('p.bar', { n: fmtSmart(p.atmo.pressure) }) }] : [])] : [{ k: t('tab.atmo'), v: t('gas.none') }] },
  ];
}
function simpleRows(obj: SkyObj, facts: StarFacts | null): Row[] {
  if (obj.kind === 'sun') return [
    { k: t('p.diameter'), v: t('u.km', { n: fmtNum(SUN.diameterKm) }), sub: t('u.earths', { n: fmtNum(SUN.diameterEarths) }) }, { k: t('p.mass'), v: t('u.earths', { n: fmtNum(SUN.massE) }) },
    { k: t('f.temp'), v: t('u.K', { n: fmtNum(SUN.tempK) }) }, { k: t('f.spectral'), v: SUN.spectral }, { k: t('p.day'), v: t('u.days', { n: fmtNum(SUN.rotationDays) }) },
    { k: t('p.composition'), v: gases(SUN.gases) }, { k: t('p.escape'), v: t('u.kms', { n: fmtNum(SUN.escape, 1) }) }];
  if (obj.kind === 'star') {
    const rows: Row[] = [{ k: t('f.colour'), v: t(`star.class.${bvToClass(obj.bv ?? 0.6)}` as StringKey) }];
    if (facts?.spectral) rows.push({ k: t('f.spectral'), v: facts.spectral });
    if (facts?.distLy) rows.push({ k: t('f.dist'), v: t('u.ly', { n: fmtSmart(facts.distLy) }) });
    if (facts?.tempK) rows.push({ k: t('f.temp'), v: t('u.K', { n: fmtNum(facts.tempK) }) });
    if (facts?.radiusSun) rows.push({ k: t('f.radius'), v: t('u.sunR', { n: fmtSmart(facts.radiusSun) }) });
    if (facts?.massSun) rows.push({ k: t('f.mass'), v: t('u.sunR', { n: fmtSmart(facts.massSun) }) });
    if (facts?.lumSun) rows.push({ k: t('f.lum'), v: t('u.sunR', { n: fmtSmart(facts.lumSun) }) });
    return rows;
  }
  if (obj.kind === 'dso') return [
    { k: t('obj.catalogue'), v: [obj.id.slice(4), obj.ngc].filter(Boolean).join(' · ') }, ...(obj.dim ? [{ k: t('obj.size'), v: t('obj.arcmin', { n: obj.dim.replace('x', ' × ') }) }] : []),
    { k: t('obj.magnitude'), v: fmtMag(obj.mag), sub: obj.mag < 4.5 ? t('obj.nakedEye') : obj.mag < 6.2 ? t('obj.darkSky') : obj.mag < 9 ? t('obj.binoculars') : t('obj.telescope') }];
  return [];
}

function Rows({ rows }: { rows: Row[] }) {
  return <div className="card" style={{ padding: '2px 16px' }}>{rows.map(r => <div className="kv" key={r.k}><span className="k">{r.k}</span><span className="v num">{r.v}{r.sub && <small>{r.sub}</small>}</span></div>)}</div>;
}
const Paras = ({ text }: { text: string }) => <>{text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</>;

/** A planet with its moons where they are right now, laid out as a small telescope shows them: Jupiter with Io,
 *  Europa, Ganymede and Callisto, or Saturn with Titan. */
function MoonsStrip({ planet, compact }: { planet: 'jupiter' | 'saturn'; compact?: boolean }) {
  const tt = useT(); useApp(s => s.bodies); useApp(s => s.satVersion);
  let moons: PlanetMoon[] = []; try { moons = planet === 'jupiter' ? jupiterMoons(new Date(simNow())) : saturnMoons(new Date(simNow())); } catch { return null; }
  if (!moons.length) return null;
  const span = Math.max(planet === 'jupiter' ? 14 : 22, ...moons.map(m => Math.abs(m.east))) * 1.12, W = 320, cy = compact ? 16 : 24, k = (W / 2 - 14) / span, X = (east: number) => W / 2 - east * k, r = Math.max(4, k);
  // Names sit under their moons. Moons that are close together would print their names over each other, so a name
  // that does not fit beside the one before it drops to the next row.
  const rowEnd: number[] = [], names = moons.map(m => { const name = tt(`moon.${m.id}` as StringKey); return { m, name, x: X(m.east), w: name.length * 6.2 + 8, row: 0 }; }).sort((a, b) => a.x - b.x);
  for (const n of names) { let row = 0; while (rowEnd[row] !== undefined && rowEnd[row] > n.x - n.w / 2) row++; rowEnd[row] = n.x + n.w / 2; n.row = row; }
  const H = (compact ? 46 : 64) + (rowEnd.length - 1) * 13;
  const title = tt(planet === 'jupiter' ? 'moons.title' : 'moons.titleSaturn');
  return (
    <div className={'jmoons' + (compact ? ' compact' : '')}>
      {!compact && <b>{title}</b>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} style={{ direction: 'ltr' }}>
        <line x1="6" y1={cy} x2={W - 6} y2={cy} stroke="rgba(170,195,255,0.18)" strokeWidth="1" />
        {planet === 'jupiter'
          ? <><circle cx={W / 2} cy={cy} r={r} fill="#E6C99A" /><ellipse cx={W / 2} cy={cy - r * 0.28} rx={r * 0.92} ry={r * 0.12} fill="#B98E5E" opacity="0.7" /></>
          : <><ellipse cx={W / 2} cy={cy} rx={r * 2.25} ry={r * 0.5} fill="none" stroke="#CDB57F" strokeWidth="1.3" transform={`rotate(-8 ${W / 2} ${cy})`} /><circle cx={W / 2} cy={cy} r={r} fill="#E6D3A3" /></>}
        {names.map(n => <g key={n.m.id}><circle cx={n.x} cy={cy - n.m.north * k} r="2.4" fill="#EEF2FF" /><text x={n.x} y={cy + (compact ? 22 : 26) + n.row * 13} textAnchor="middle" fontSize="10.5" fill="#B6C1E6">{n.name}</text></g>)}
        {!compact && <><text x="6" y={H - 4} fontSize="9.5" fill="#7F8BB5">{tt('moons.east')}</text><text x={W - 6} y={H - 4} textAnchor="end" fontSize="9.5" fill="#7F8BB5">{tt('moons.west')}</text></>}
      </svg>
      {!compact && <span className="muted">{tt(planet === 'jupiter' ? 'moons.note' : 'moons.noteSaturn')}</span>}
    </div>
  );
}

/** Full page for one object: where it is now, key facts, and the article. */
export function ObjectPage({ id }: { id: ObjId }) {
  const full = can('fullArticles', useEntitlements(s => s.tier));
  const mineP = useApp(s => s.gifts.find(g => g.obj === id));
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog)!, info = useObjInfo(id), rs = useRiseSet(info?.obj ?? null), facts = useStarFacts(id);
  const [res, setRes] = useState<ArticleResult | null>(null), [open, setOpen] = useState(false), [tab, setTab] = useState(0), [no3d, setNo3d] = useState<ObjId | null>(null);
  useEffect(() => { addRecent(id); }, [id]);
  // Our own text comes first. Only when there is none for this object is the encyclopedia article fetched.
  const [aboutAll, setAboutAll] = useState<Record<string, About> | null>(null), about = aboutAll?.[id] ?? null, photos = usePhotos();
  useEffect(() => { let live = true; setAboutAll(null); void getAbout(lang).then(a => live && setAboutAll(a)); return () => { live = false; }; }, [lang]);
  useEffect(() => { let live = true; setRes(null); setOpen(false); setTab(0); if (!aboutAll || aboutAll[id]) return; void getArticle(id, lang).then(r => live && setRes(r)); return () => { live = false; }; }, [id, lang, aboutAll]);
  const advanced = useApp(s=>s.layers.advanced);
  const tabs = useMemo(() => planetTabs(id), [id, lang]);
  const conStars = useMemo(() => {
    if (!id.startsWith('con:')) return []; const abbr = id.slice(4);
    return Object.entries(cat.starNames).filter(([, s]) => s.c === abbr && s.n).map(([hip]) => getObj(cat, 'star:' + hip)!).sort((a, b) => a.mag - b.mag).slice(0, 6);
  }, [id, cat]);
  const myths = mythsFor(useMyths(lang), id, info?.obj.con).map(x => x.m), fact = useMemo(() => nextFact(id, lang), [id, lang]);
  if (!info) return null;
  const hidden = hiddenHint(info, rs);
  const conFig = id.startsWith('con:') ? cat.conById.get(id.slice(4))?.art ?? null : null, conArt = conFig ? conFig.p ?? conFig.f : null;
  const { obj } = info, art = res?.article ?? null, st = statusText(info, rs), dist = distanceTile(obj, facts, true), rows = simpleRows(obj, facts), isCon = obj.kind === 'constellation', isPat = obj.kind === 'asterism';
  const ownPhoto = !id.startsWith('con:') && !id.startsWith('star:') ? photos[id] : undefined;
  const dirAttr = art && art.lang !== lang ? (art.lang === 'he' ? 'rtl' : 'ltr') : undefined;
  // The picture at the top: the 3D model where there is one, otherwise (or when 3D graphics fail) a photo or a drawing.
  const live3d = has3d(id) && no3d !== id, isSat = obj.kind === 'satellite';
  const still = ownPhoto ? <img src={assetUrl('content/' + ownPhoto)} alt="" className={id === 'sun' ? 'sunphoto' : undefined} /> : conArt ? <img src={assetUrl(conArt)} alt="" className={conFig?.p ? 'engraving' : 'figure'} />
    : id.startsWith('pat:') ? <span className="pic under"><ConFigure id={id} w={400} h={260} pad={0.2} /></span>
    : obj.dsoKind ? <span className="pic under"><DsoPortrait kind={obj.dsoKind} seed={obj.id} dim={obj.dim} /></span>
    : <span className="pic under"><StarPortrait bv={obj.kind === 'star' ? obj.bv ?? 0.6 : FALLBACK_BV[obj.id] ?? 0.5} seed={obj.id} scale={0.8} /></span>;
  const satNow = isSat ? satInfo(id, new Date(simNow()), useApp.getState().location.lat, useApp.getState().location.lon) : null;
  return (
    <div className="screen solid">
      <div className="screen-in flush">
        <div className={'hero object-hero' + (has3d(id) ? ' with3d' : '')}>
          {live3d ? <Hero3D id={id} key={id} fallback={still} onFail={() => setNo3d(id)} /> : still}

          <div className="back"><BackButton onClick={pop} /></div>
          <div className="back end"><FavButton id={id} glass /></div>
          <div className="title"><div className="eyebrow plain">{info.kindLine}</div><h1 className="display">{info.name}</h1></div>
        </div>
        <div className="pad" style={{ flex: 1, paddingBottom: 'calc(16px + var(--sb))' }}>

          {advanced && ['star','planet','moon','dso','constellation'].includes(obj.kind) && <p className="muted">
            J2000 · {tt('cert.f.ra')} <bdi>{(obj.ra/15).toFixed(3)} h</bdi> · {tt('cert.f.dec')} <bdi>{obj.dec.toFixed(2)}°</bdi>
          </p>}
          <div className={'tiles' + (dist && !isCon ? '' : ' three')}>
            {!isCon && !isSat && !isPat && <div className="tile"><Fit>{fmtMag(obj.mag)}</Fit><span>{tt('obj.magnitude')}</span></div>}
            <div className="tile"><Fit>{fmtAlt(info.alt)}</Fit><span>{tt('obj.altitude')}</span></div>
            <div className="tile"><Fit>{fmtDir(info.az)}</Fit><span>{tt('obj.direction')}</span></div>
            {dist && <div className="tile"><Fit>{dist.v}</Fit><span>{dist.k}</span></div>}
            {satNow && <div className="tile"><Fit>{tt('u.km', { n: fmtNum(Math.round(satNow.heightKm)) })}</Fit><span>{tt('sat.height')}</span></div>}
            {isCon && <div className="tile"><b>{obj.names.la}</b><span>{id.slice(4)}</span></div>}
            {isPat && obj.con && <button className="tile" onClick={() => select('con:' + obj.con)}><b>{nameOf(getObj(cat, 'con:' + obj.con), lang)}</b><span>{tt('kind.constellation')}</span></button>}
          </div>
          {obj.kind === 'moon' && <div className="note">{moonPhaseName(new Date(simNow()))} · {tt('obj.lit', { pct: Math.round((useApp.getState().bodies.find(b => b.id === 'moon')?.phase ?? 0) * 100) })}</div>}
          {!rs?.neverUp && <NightBar obj={obj} fallback={rs && !rs.alwaysUp ? <div className="times num"><span>{tt('obj.rises')} <b>{fmtTime(rs.rise)}</b></span><span>{tt('obj.highest')} <b>{fmtTime(rs.transit)}</b></span><span>{tt('obj.sets')} <b>{fmtTime(rs.set)}</b></span></div> : null} />}

          <div className="status"><b>{st.main}</b>{st.sub && <span className="num">{st.sub}</span>}</div>
          {fact && <p className="fact">{fact}</p>}
          {hasWhen(obj) && <button className="mythlink" onClick={() => push({ name: 'when', id })}><Icon name="clock" size={16} /><span>{tt('when.title')}</span><Icon name="fwd" size={16} flip={document.documentElement.dir === 'rtl'} /></button>}
          {id === 'planet:jupiter' && <MoonsStrip planet="jupiter" />}
          {id === 'planet:saturn' && <MoonsStrip planet="saturn" />}
          <PublicNameLine id={id} />
          {canBuy(obj) && mineP && <button className="secondary buy" onClick={() => push({ name: 'gift', gid: mineP.gid })}><Icon name="sky" size={18} />{tt('gift.view')}</button>}
          {canBuy(obj) && !mineP && <button className="secondary buy" onClick={() => push({ name: 'buy', id })}><Icon name="sky" size={18} />{tt(buyEntryKey(obj))}</button>}
          <GalleryStrip id={id} />
          {about ? <><h2>{tt('obj.about')}</h2><div className="prose"><Paras text={about.summary} /></div></>
            : art?.summary && <><h2>{tt('obj.about')}</h2><div className="prose" dir={dirAttr}><Paras text={art.summary} /></div></>}

          {myths.length > 0 && <>
            <h2>{tt('obj.myths')}</h2>
            <div className="card list">{myths.map(m => (
              <button className="item tall" key={m.id} onClick={() => push({ name: 'myth', id: m.id })}>
                <span className="grow"><span className="t">{m.title}</span><span className="s">{m.origin} · {m.teaser}</span></span><Chevron />
              </button>))}</div>
          </>}

          {tabs && <>
            <div className="chips">{tabs.map((tb, i) => <button key={tb.key} className={'chip ' + (i === tab ? 'on' : 'plain')} onClick={() => setTab(i)}>{tt(tb.key)}</button>)}</div>
            <Rows rows={tabs[tab].rows} />
          </>}
          {!tabs && rows.length > 0 && <><h2>{tt('obj.atAGlance')}</h2><Rows rows={rows} /></>}
          {conStars.length > 0 && <>
            <h2>{tt('obj.stars')}</h2>
            <div className="card list">{conStars.map(s => (
              <button className="item" key={s.id} onClick={() => push({ name: 'object', id: s.id })}>
                <span className="pic thumb small"><StarPortrait bv={s.bv ?? 0.6} seed={s.id} /></span>
                <span className="grow"><span className="t">{nameOf(s, lang)}</span><span className="s num">{tt('obj.magnitude')} {fmtMag(s.mag)}</span></span><Chevron />
              </button>))}</div>
          </>}

          {about && <div className="prose own">{about.sections.slice(0, full ? undefined : 1).map((sec, i) => <div key={i}><h3>{sec.h}</h3><Paras text={sec.text} /></div>)}</div>}
          {about && !full && about.sections.length > 1 && <button className="secondary" onClick={() => openPaywall('fullArticles')}><Icon name="lock" size={16} />{tt('art.more')}</button>}
          {!about && aboutAll && res === null && <p className="muted">{tt('art.loading')}</p>}
          {!about && res && !art && <p className="muted">{isSat ? tt('sat.about') : res.state === 'offline' ? tt('art.offline') : tt('art.none')}</p>}
          {!about && art && art.sections.length > 0 && <>
            <h2>{tt('art.title')}</h2>
            {res?.state === 'fallback' && <div className="note">{tt('art.fallback')}</div>}
            {open
              ? <div className="prose" dir={dirAttr}>{art.sections.map((s, i) => <div key={i}>{s.level <= 2 ? <h3>{s.h}</h3> : <h4>{s.h}</h4>}<Paras text={s.text} /></div>)}</div>
              : <button className="secondary" onClick={() => withFeature('fullArticles', () => setOpen(true))}>{tt('art.expand')}<Icon name="arrow" size={16} flip={document.documentElement.dir === 'rtl'} /></button>}
          </>}
          {!about && art && <p className="credit"><a href={art.url} target="_blank" rel="noreferrer">{tt('art.readOn')}</a></p>}
          <div className="bar"><button className="primary" onClick={() => showInSky(id)}><Icon name="go" size={18} />{tt('obj.guide')}</button>{has3d(id) && <Open3DButton id={id} />}</div>
        </div>
      </div>
    </div>
  );
}
export const articleUnlocked = () => can('fullArticles');
