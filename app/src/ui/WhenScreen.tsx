// "When to see it": for a satellite, its coming passes, each with how light the sky will be; for anything else, the hours
// it is up in a dark sky on the coming night, the day it comes back when it is hidden, and its best months.
// Each line with a real date can be marked with the bell, which keeps it under Saved › Events.
import { useMemo, useState } from 'react';
import { can, openPaywall, useEntitlements } from '../core/entitlements';
import { upcomingEvents } from '../core/events';
import { compassName, fmtNum, fmtTime, loc, useT } from '../core/i18n';
import { allPasses, satCount, type FullPass, ISS_ID } from '../core/satellites';
import { pop, useApp, type Mark } from '../core/store';
import type { ObjId, SkyObj } from '../core/types';
import { outlook } from '../core/when';
import { BackButton, useObjInfo, useTick } from './common';
import { Icon } from './icons';
import { Bell, dayTime, dayWord, passTag, SkyIcon, type SkyKind } from './marks';
import { PassChart } from './PassChart';

const HOUR = 3600e3, MIN = 60e3, DAYS = 10;
/** Objects that have this screen. */
export const hasWhen = (o: SkyObj) => o.kind === 'satellite' || o.kind === 'star' || o.kind === 'planet' || o.kind === 'moon' || o.kind === 'dso' || o.kind === 'constellation' || o.kind === 'asterism';

const passMark = (p: FullPass): Mark => ({ kind: 'pass', obj: p.id, at: p.start.getTime(), end: p.end.getTime(), alt: p.maxAlt, sky: p.sky });

function Passes({ id }: { id: ObjId }) {
  const tt = useT(), place = useApp(s => s.location), satV = useApp(s => s.satVersion), plus = can('satellites', useEntitlements(s => s.tier)) || id === ISS_ID,   // the space station is free for everyone
    [all, setAll] = useState(false), [open, setOpen] = useState<number | null>(null);
  useTick(60000);
  const hour = Math.floor(Date.now() / HOUR), passes = useMemo(() => (plus ? allPasses(id, new Date(hour * HOUR), DAYS * 24, place.lat, place.lon) : []), [id, plus, place.lat, place.lon, hour, satV]);
  if (!plus) return (
    <div className="card list">
      <button className="item" onClick={() => openPaywall('satellites')}>
        <span className="skyic gold"><Icon name="lock" size={18} /></span>
        <span className="grow"><span className="t">{tt('when.passes')}</span><span className="s">{tt('sat.plus')}</span></span>
      </button>
    </div>
  );
  const now = Date.now(), coming = passes.filter(p => p.end.getTime() > now), list = (all ? coming : coming.filter(p => p.seen)).slice(0, all ? 40 : 14);
  return (
    <>
      <div className="seg2" role="group" aria-label={tt('when.passes')}>
        <button className={all ? '' : 'on'} aria-pressed={!all} onClick={() => setAll(false)}>{tt('when.seenOnly')}</button>
        <button className={all ? 'on' : ''} aria-pressed={all} onClick={() => setAll(true)}>{tt('when.all')}</button>
      </div>
      <div className="label" role="heading" aria-level={2}>{tt('when.passes')}</div>
      {list.length === 0 ? <p className="muted" style={{ marginInline: 6 }}>{tt(satCount() ? 'when.noPasses' : 'when.noOrbit')}</p> : (
        <div className="card list">{list.map(p => { const tag = p.seen ? passTag(id, p.maxAlt) : null, key = p.start.getTime(), isOpen = open === key; return (
          <div className="passrow" key={key}>
            <div className={'item split' + (p.seen ? '' : ' off')}>
              <button className="rowhit" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                <SkyIcon sky={p.sky} />
                <span className="grow">
                  <span className="t num">{dayTime(p.start)}{tag && <span className="tag">{tag}</span>}</span>
                  <span className="s num">{p.seen ? tt('when.passLine', { min: fmtNum(Math.max(1, Math.round((p.end.getTime() - p.start.getTime()) / MIN))), alt: fmtNum(Math.round(p.maxAlt)), dir: compassName(p.azStart) }) : tt(p.why === 'day' ? 'when.day' : 'when.shadow')}</span>
                </span>
                <span className={'muted fold' + (isOpen ? ' open' : '')}><Icon name="down" size={18} /></span>
              </button>
              {p.seen && <Bell m={passMark(p)} />}
            </div>
            {isOpen && <PassChart p={p} />}
          </div>); })}</div>
      )}
      <div className="legend">
        <span><SkyIcon sky="dark" size={16} />{tt('when.legendDark')}</span><span><SkyIcon sky="dusk" size={16} />{tt('when.legendTwilight')}</span>
        {all && <span><SkyIcon sky="day" size={16} />{tt('when.legendDay')}</span>}<span className="gold"><Icon name="bell" size={16} />{tt('when.legendMarked')}</span>
      </div>
    </>
  );
}

function Row({ sky, title, sub, mark }: { sky: SkyKind; title: string; sub: string; mark?: Mark }) {
  return <div className="item"><SkyIcon sky={sky} /><span className="grow"><span className="t num">{title}</span><span className="s num">{sub}</span></span>{mark && <Bell m={mark} />}</div>;
}

function Seasons({ obj }: { obj: SkyObj }) {
  const tt = useT(), place = useApp(s => s.location), lang = useApp(s => s.lang);
  useTick(60000);
  const slot = Math.floor(Date.now() / (10 * MIN)), o = useMemo(() => outlook(obj, new Date(slot * 10 * MIN), place.lat, place.lon), [obj.id, place.lat, place.lon, slot]);
  // A planet at its brightest (opposition) is the one dated event worth listing with it.
  const peak = useMemo(() => (obj.kind === 'planet' ? upcomingEvents(new Date(), place.lat, place.lon, 14).find(e => e.kind === 'planet' && e.target === obj.id) ?? null : null), [obj.id, place.lat, place.lon, lang]);
  if (o.never) return <div className="note">{tt('obj.neverUp')}</div>;
  const w = o.window, b = o.back, s = o.season && o.season.topAlt > 3 ? o.season : null, month = (d: Date) => new Intl.DateTimeFormat(loc(), { month: 'long' }).format(d);
  const soon = b && b.at.getTime() - Date.now() < 6 * 86400e3;
  return (
    <>
      {w && <>
        <div className="label" role="heading" aria-level={2}>{tt('when.comingNight')}</div>
        <div className="card list"><Row sky={w.deep ? 'dark' : w.evening ? 'dusk' : 'dawn'} title={`${dayWord(w.from)} ${tt('when.fromTo', { from: fmtTime(w.from), to: fmtTime(w.to) })}`}
          sub={tt('when.top', { time: fmtTime(w.top), alt: fmtNum(Math.round(w.topAlt)), dir: compassName(w.topAz) })} mark={{ kind: 'window', obj: obj.id, at: w.from.getTime(), end: w.to.getTime(), sky: w.deep ? 'dark' : w.evening ? 'dusk' : 'dawn' }} /></div>
      </>}
      {!w && b && <>
        <div className="label" role="heading" aria-level={2}>{tt('when.next')}</div>
        <div className="card list"><Row sky={b.evening ? 'dusk' : 'dawn'} title={soon ? dayTime(b.at) : dayWord(b.at)} sub={tt(b.evening ? 'when.backEvening' : 'when.backDawn', { dir: compassName(b.az) })}
          mark={{ kind: 'back', obj: obj.id, at: b.at.getTime(), evening: b.evening }} /></div>
      </>}
      {(s || peak || o.always) && <>
        <div className="label" role="heading" aria-level={2}>{tt('when.year')}</div>
        <div className="card list">
          {peak && <Row sky="dark" title={dayWord(peak.at, new Date(), false)} sub={`${peak.title} · ${peak.detail}`} mark={{ kind: 'event', obj: peak.target, at: peak.at.getTime(), key: peak.key, evKind: peak.kind, title: peak.title, detail: peak.detail }} />}
          {s && <Row sky="cal" title={tt('when.fromTo', { from: month(s.from), to: month(s.to) })}
            sub={s.topAlt > 75 ? tt('when.seasonTop') : tt(s.topAlt > 45 ? 'when.seasonHigh' : s.topAlt > 25 ? 'when.seasonMid' : 'when.seasonLow', { dir: tt(s.south ? 'dirName.S' : 'dirName.N') })} />}
          {o.always && <Row sky="dark" title={tt('obj.alwaysUp')} sub={tt('when.always')} />}
        </div>
      </>}
      {!w && !b && !s && !peak && <p className="muted" style={{ marginInline: 6 }}>{tt('when.nowhere')}</p>}
    </>
  );
}

export function WhenScreen({ id }: { id: ObjId }) {
  const tt = useT(), info = useObjInfo(id);
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /><div style={{ minWidth: 0 }}><div className="eyebrow plain">{info?.name}</div><h1>{tt('when.title')}</h1></div></div>
        {id.startsWith('sat:') ? <Passes id={id} /> : info ? <Seasons obj={info.obj} /> : null}
      </div>
    </div>
  );
}
