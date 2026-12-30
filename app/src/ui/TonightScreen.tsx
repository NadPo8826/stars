import { useWeekly, Weekly } from './Practice';
// Tonight: the Moon, when it gets dark, and a short list of things worth stepping outside for.
import { useMemo, useState } from 'react';
import { altAzOf, bodyStates, DEG, equToVec, moonPhaseAngle, mul, nightInfo, riseTransitSet, skyMatrix, type NightInfo } from '../core/astro';
import { assetUrl, conCentre, designationOf, getObj, nameOf, type Catalog } from '../core/catalog';
import { pop, push, simNow, useApp } from '../core/store';
import { compassName, currentLang, fmtDate, fmtNum, fmtTime, loc as locale, t, useT } from '../core/i18n';
import { ISS_ID, satCount, visiblePasses } from '../core/satellites';
import type { ObjId } from '../core/types';
import type { StringKey } from '../core/i18n/en';
import { BackButton, Chevron, fmtMag, showInSky, useTick } from './common';
import { can, useEntitlements, withFeature } from '../core/entitlements';
import { Icon } from './icons';
import { MenuRow } from './LearnScreens';
import { StargazingCard } from './Forecast';
import { startTour, THEMES } from './Tour';
import { moonPhaseName } from './ObjectViews';
import { ComingUp, jumpTo } from './ComingUp';
import { ConFigure, ObjPicture } from './Pictures';
import { NightChart } from './NightChart';

const HOUR = 3600e3, MIN = 60e3;
const PLANETS: ObjId[] = ['planet:mercury', 'planet:venus', 'planet:mars', 'planet:jupiter', 'planet:saturn'];
const SHOWCASE = ['Ori', 'UMa', 'Sco', 'Cyg', 'Leo', 'Cas', 'Sgr', 'Tau', 'Gem', 'Lyr', 'Peg', 'And', 'CMa', 'Boo', 'Vir'];

/** The Moon as it looks now. `lit` is the sunlit fraction (0–1); the bright limb is on the right while waxing (mirrored for southern observers). */
export function MoonDisc({ size, lit, waxing, south = false }: { size: number; lit: number; waxing: boolean; south?: boolean }) {
  const dark = Math.max(0, Math.min(1, 1 - lit)), right = waxing === south;   // the shadow hugs the limb away from the Sun
  // Shadow outline: half the limb, then back along the terminator, which is half an ellipse seen edge-on to some degree.
  const d = `M36 10A26 26 0 0 ${right ? 1 : 0} 36 62A${(26 * Math.abs(1 - 2 * dark)).toFixed(2)} 26 0 0 ${(dark < 0.5) === right ? 0 : 1} 36 10z`;
  return (
    <svg className="glyph" aria-hidden="true" width={size} height={size} viewBox="0 0 72 72" style={{ flex: 'none' }}>
      <image href={assetUrl('content/img/moon.jpg')} x="7" y="7" width="58" height="58" transform={south ? 'rotate(180 36 36)' : undefined} />
      {dark > 0.005 && <path d={d} fill="#060e23" fillOpacity=".89" />}
    </svg>
  );
}

interface Ev { id: ObjId; at: Date; key: 'tonight.highest' | 'tonight.risesE' | 'tonight.setsE' | 'tonight.pass'; alt: number; az: number; mag?: number; min?: number; }
const byTime = (a: Ev, b: Ev) => a.at.getTime() - b.at.getTime();

/** Height, direction and brightness of a planet at one moment. */
function bodyAt(id: ObjId, date: Date, lat: number, lon: number) {
  const b = bodyStates(date, lat, lon).find(x => x.id === id)!;
  return { ...altAzOf(mul(skyMatrix(date, lat, lon), equToVec(b.ra, b.dec))), mag: b.mag };
}

/** Sun times for tonight and what happens between them. Runs a few dozen astronomy searches, so callers memoize it. */
function planNight(cat: Catalog, now: Date, lat: number, lon: number): { night: NightInfo; events: Ev[] } {
  let night = nightInfo(now, lat, lon);
  // nightInfo looks back 12 hours, which on a summer morning still finds the night that just ended: move on to the coming one.
  if (night.sunrise && night.sunrise.getTime() < now.getTime()) night = nightInfo(new Date(night.sunrise.getTime() + 12 * HOUR), lat, lon);
  const whole = !!night.sunset && !!night.sunrise && night.sunrise.getTime() > night.sunset.getTime();
  const from = whole ? night.sunset!.getTime() : now.getTime(), to = whole ? night.sunrise!.getTime() : from + 12 * HOUR, edge = whole ? 45 * MIN : 0;
  const dark = !!night.dusk && !!night.dawn && night.dawn.getTime() > night.dusk.getTime();
  const d0 = dark ? night.dusk!.getTime() : from, d1 = dark ? night.dawn!.getTime() : to;
  const within = (d: Date | null, a: number, b: number): d is Date => !!d && d.getTime() >= a && d.getTime() <= b;
  const events: Ev[] = [];

  // Planets: one line each. Highest point if it happens at night, otherwise a rise or set that is clear of the twilight glow.
  for (const id of PLANETS) {
    try {
      const rs = riseTransitSet(id, new Date(from), lat, lon), top = within(rs.transit, from, to) ? bodyAt(id, rs.transit, lat, lon) : null;
      if (top && top.alt > 0) events.push({ id, at: rs.transit!, key: 'tonight.highest', ...top });
      else if (within(rs.rise, from, to - edge)) events.push({ id, at: rs.rise, key: 'tonight.risesE', ...bodyAt(id, rs.rise, lat, lon) });
      else if (within(rs.set, from + edge, to)) events.push({ id, at: rs.set, key: 'tonight.setsE', ...bodyAt(id, rs.set, lat, lon) });
    } catch { /* a search failed near the poles: skip this planet */ }
  }

  // Well-known constellations that cross their highest point, well above the horizon, while the sky is dark.
  const cons: Ev[] = [];
  for (const abbr of SHOWCASE) {
    const c = cat.conById.get(abbr); if (!c) continue;
    const [ra, dec] = conCentre(c), alt = 90 - Math.abs(lat - dec); if (alt <= 25) continue;
    const top = riseTransitSet({ ra, dec }, new Date(d0), lat, lon).transit;
    if (within(top, d0, d1)) cons.push({ id: 'con:' + abbr, at: top, key: 'tonight.highest', alt, az: dec > lat ? 0 : 180 });
  }
  events.push(...cons.sort(byTime).slice(0, 3));

  // Space Station passes. Orbit data only predicts a couple of weeks either way, so far-off dates get none rather than made-up times.
  if (satCount() > 0 && Math.abs(from - Date.now()) < 14 * 24 * HOUR) {
    for (const p of visiblePasses(ISS_ID, new Date(from), (to - from) / HOUR, lat, lon))
      events.push({ id: ISS_ID, at: p.start, key: 'tonight.pass', alt: p.maxAlt, az: p.azAtPeak, min: Math.max(1, Math.ceil((p.end.getTime() - p.start.getTime()) / MIN)) });
  }
  return { night, events: events.sort(byTime) };
}

const cap = (s: string) => s.charAt(0).toLocaleUpperCase(currentLang()) + s.slice(1);
/** The small print under an event title, as separate phrases. */
function detailOf(e: Ev, cat: Catalog): string[] {
  if (e.key === 'tonight.pass') return [t('tonight.passDetail', { min: e.min ?? 1, alt: Math.round(e.alt), dir: compassName(e.az) })];
  const up = t('sky.up', { alt: Math.round(e.alt) });
  if (e.id.startsWith('con:')) { const o = getObj(cat, e.id); return [o ? designationOf(cat, o, currentLang()) : '', up].filter(Boolean); }   // Latin name, or the everyday one where the title is already Latin
  return [cap(compassName(e.az)), e.key === 'tonight.highest' ? up : `${t('obj.magnitude')} ${fmtMag(e.mag ?? 0)}`];
}

/** The night `off` evenings from tonight. Nights are counted from the evening tonight's plan belongs to (after midnight that was yesterday's). */
function useNight(off: number) {
  const cat = useApp(s => s.catalog)!, loc = useApp(s => s.location), satV = useApp(s => s.satVersion);
  useTick(30000); useApp(s => s.clock);
  const now = new Date(simNow()), hour = Math.floor(now.getTime() / HOUR);   // the plan is recomputed at most hourly
  const tonight = useMemo(() => planNight(cat, new Date(simNow()), loc.lat, loc.lon), [cat, loc.lat, loc.lon, hour, satV]);
  const eve = tonight.night.sunset ?? now, eveKey = `${eve.getFullYear()}-${eve.getMonth()}-${eve.getDate()}`;
  const dayAt = (k: number) => new Date(eve.getFullYear(), eve.getMonth(), eve.getDate() + k, 12), day = dayAt(off);
  const other = useMemo(() => (off ? planNight(cat, dayAt(off), loc.lat, loc.lon) : null), [cat, loc.lat, loc.lon, off, eveKey, satV]);
  const { night, events } = other ?? tonight;
  return { cat, loc, now, dayAt, day, night, events };
}
const dayMonth = (d: Date, month: 'long' | 'short' = 'long') => new Intl.DateTimeFormat(locale(), { day: 'numeric', month }).format(d);

/** Things to see on one night, by the clock. Tapping one shows it now, or moves the sky to that night (part of Plus). */
function EventRows({ events, off, cat }: { events: Ev[]; off: number; cat: Catalog }) {
  const tt = useT(), lang = useApp(s => s.lang), bodies = useApp(s => s.bodies);
  return <>{events.map(e => (
    <button className="item" key={e.id + e.key + e.at.getTime()} onClick={() => (off ? withFeature('timeTravel', () => jumpTo(e.at, e.id)) : showInSky(e.id))}>
      <span className="time num">{fmtTime(e.at)}</span>
      <span className="grow">
        <span className="t">{tt(e.key, { name: e.id === ISS_ID ? tt('sat.iss') : nameOf(getObj(cat, e.id, bodies), lang) })}</span>
        <span className="s num">{detailOf(e, cat).map((p, i) => <span key={i}>{i > 0 && ' · '}<bdi>{p}</bdi></span>)}</span>
      </span>
      <Chevron />
    </button>))}</>;
}

/** The Tonight tab: the conditions, a tour, the next things to see, and a menu to the rest. */
export function TonightScreen() {
  const tt = useT(), lang = useApp(s => s.lang), bodies = useApp(s => s.bodies), week = useWeekly().pick;
  const plus = can('tour', useEntitlements(s => s.tier));
  // Any other night can be looked at too.
  const [off, setOff] = useState(0), { cat, loc, now, dayAt, day, night, events } = useNight(off);
  const apart = (k: number) => Math.round((dayAt(k).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / 86400e3);
  const chip = (k: number) => (k === 0 ? tt('when.tonight') : apart(k) === 0 ? tt('when.evening') : apart(k) === 1 ? tt('when.tomorrow') : new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(dayAt(k)));
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const heading = off === 0 ? tt('tonight.title') : apart(off) === 0 ? tt('tonight.titleEvening') : apart(off) === 1 ? tt('tonight.titleTomorrow') : tt('tonight.titleOn', { date: dayMonth(day) });
  const pickDate = (v: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v); if (m) setOff(Math.max(0, Math.round((new Date(+m[1], +m[2] - 1, +m[3], 12).getTime() - dayAt(0).getTime()) / 86400e3))); };

  const moonAt = off ? new Date(day.getTime() + 10 * HOUR) : now, angle = moonPhaseAngle(moonAt), lit = (off ? null : bodies.find(b => b.id === 'moon')?.phase) ?? (1 - Math.cos(angle * DEG)) / 2;
  // The hours the stargazing verdict covers: from full darkness (or an hour after sunset) to dawn, never before now.
  const darkFrom = night.dusk?.getTime() ?? (night.sunset ? night.sunset.getTime() + HOUR : 0), darkTo = night.dawn?.getTime() ?? (night.sunrise ? night.sunrise.getTime() - HOUR : 0);
  const wxFrom = off ? darkFrom : Math.max(darkFrom, now.getTime()), wxTo = darkFrom ? darkTo : 0;
  const ahead = events.filter(e => off || e.at >= now), next = ahead.slice(0, 3);
  const advice = lit < 0.25 ? tt('tonight.moonDark') : lit > 0.7 ? tt('tonight.moonBright') : tt('tonight.moonSome');
  const place = loc.source === 'default' ? tt('loc.default') : loc.source === 'gps' ? tt('loc.current') : loc.name;
  return (
    <div className="screen">
      <div className="screen-in">
        <div className="tonight-head">
          <div className="eyebrow">{fmtDate(off ? day : now)}{place && <> · <bdi>{place}</bdi></>}</div>
          <h1>{heading}</h1>
          <button className="calendar-link" onClick={() => push({ name: 'calendar', at: day.getTime() })}><span><Icon name="cal" size={26} /></span>{tt('calendar.title')}</button>
        </div>
        <div className="chips scroll" role="group" aria-label={tt('tonight.pickDate')}>
          {[0, 1, 2, 3, 4].map(k => <button key={k} className={'chip ' + (k === off ? 'on' : 'plain')} aria-pressed={k === off} onClick={() => setOff(k)}>{chip(k)}</button>)}
          <label className={'chip datechip ' + (off > 4 ? 'on' : 'plain')}>
            <Icon name="cal" size={16} />{off > 4 ? dayMonth(day, 'short') : tt('tonight.pickDate')}
            <input type="date" aria-label={tt('tonight.pickDate')} min={iso(dayAt(0))} max={iso(dayAt(730))} value={iso(day)} onChange={e => pickDate(e.target.value)} />
          </label>
        </div>

        <button className="card next-lesson" onClick={() => void startTour(off ? day : undefined)}>
          <span className="pic thumb" style={{ backgroundImage: `url("${assetUrl('data/milkyway.jpg')}")`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
          <span className="grow"><span className="t">{tt(off ? 'tour.titleOn' : 'tour.title')}</span><span className="s">{tt('tour.short')}</span></span>
          <span className="go">{tt('learn.start')}</span>
        </button>

        <div className="card padded night-sum">
          <MoonDisc size={64} lit={lit} waxing={angle < 180} south={loc.lat < 0} />
          <div><b>{moonPhaseName(moonAt)} · <bdi className="num">{Math.round(lit * 100)}%</bdi></b><p>{advice}</p></div>
          <div className="times">
            <span><Icon name="sunset" size={18} />{tt('tonight.sunset')} <b className="num">{fmtTime(night.sunset)}</b></span>
            <span><Icon name="moon" size={16} />{tt('tonight.dark')} <b className="num">{fmtTime(night.dusk)}</b></span>
            <span><Icon name="sunrise" size={18} />{tt('tonight.sunrise')} <b className="num">{fmtTime(night.sunrise)}</b></span>
          </div>
        </div>
        {!night.dusk && <div className="note">{tt('tonight.noDark')}</div>}
        {wxTo > wxFrom && <StargazingCard from={wxFrom} to={wxTo} moonLit={lit} lat={loc.lat} lon={loc.lon} title={off ? tt('wx.titleOn') : undefined} />}

        <div className="label" role="heading" aria-level={2}>{tt('tonight.see')}</div>
        <div className="card list">
          {next.length ? <EventRows events={next} off={off} cat={cat} /> : <p className="muted" style={{ margin: 14 }}>{tt('tonight.none')}</p>}
          <MenuRow icon="clock" title={tt('tonight.all')} note={events.length ? fmtNum(events.length) : undefined} onClick={() => push({ name: 'night', part: 'hours', off })} />
        </div>
        <div className="label" role="heading" aria-level={2}>{tt('tonight.more')}</div>
        <div className="card list">
          {!off && week && <MenuRow icon="check" title={tt('tonight.week')} note={nameOf(getObj(cat, week.id), lang)} onClick={() => push({ name: 'night', part: 'week', off })} />}
          <MenuRow icon="figure" title={tt('themes.menu')} plus={!plus} onClick={() => push({ name: 'night', part: 'tours', off })} />
        </div>
        <ComingUp max={3} />
      </div>
    </div>
  );
}

/** A page behind the Tonight menu: the whole night by the hour, the week's challenge, or the themed tours. */
export function NightPage({ part, off }: { part: 'hours' | 'week' | 'tours'; off: number }) {
  const tt = useT(), { cat, loc, now, day, night, events } = useNight(off);
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /><div className="titles"><h1>{tt(part === 'hours' ? 'tonight.all' : part === 'week' ? 'tonight.week' : 'themes.menu')}</h1>
          {part !== 'week' && <div className="sub">{fmtDate(off ? day : now)}</div>}</div></div>
        {part === 'week' && <Weekly />}
        {part === 'hours' && <>
          <NightChart night={night} lat={loc.lat} lon={loc.lon} onPick={(id, at) => (off || Math.abs(at.getTime() - now.getTime()) > HOUR ? withFeature('timeTravel', () => jumpTo(at, id)) : showInSky(id))} />
          {events.length > 0 ? <div className="card list"><EventRows events={events} off={off} cat={cat} /></div> : <p className="muted" style={{ marginInline: 6 }}>{tt('tonight.none')}</p>}
        </>}
        {part === 'tours' && <div className="card list">{THEMES.map(th => (
          <button key={th.id} className="item tall" onClick={() => void startTour(off ? day : undefined, th.id)}>
            <span className="pic thumb">{th.id === 'planets' ? <ObjPicture id="planet:saturn" /> : <ConFigure id={th.stops[0]} w={76} h={76} />}</span>
            <span className="grow"><span className="t">{tt(`themes.${th.id}` as StringKey)}</span><span className="s">{tt(`themes.${th.id}.sub` as StringKey)}</span></span><Chevron />
          </button>))}</div>}
      </div>
    </div>
  );
}
