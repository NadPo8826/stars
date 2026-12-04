// "Coming up": eclipses, meteor showers and other dated events. Tapping one moves the sky to that moment.
import { withFeature } from '../core/entitlements';
import { useMemo } from 'react';
import { upcomingEvents, type SkyEvent } from '../core/events';
import { goSky, setRate, setSimTime, simNow, toast, useApp } from '../core/store';
import type { ObjId } from '../core/types';
import { t } from '../core/i18n';
import { Bell } from './marks';
import { currentLang, loc, useT } from '../core/i18n';
import { skyRef } from './common';

const fmtDay = (d: Date, withYear: boolean) => new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).format(d);

/** Shows the sky as it will be at a moment, turned to an object if there is one. Part of Plus (time travel). */
export function jumpTo(at: Date, target: ObjId | null) {
  setRate(0); setSimTime(at.getTime()); goSky(); useApp.setState({ selected: target, timePanel: false, guide: null });
  if (target) window.setTimeout(() => skyRef.current?.flyTo(target), 120);
  toast(t('ev.jumped', { date: fmtDay(at, true) }), 5000);
}

export function ComingUp() {
  const tt = useT(), loc = useApp(s => s.location), lang = useApp(s => s.lang), day = Math.floor(simNow() / 86400e3);
  const events = useMemo(() => upcomingEvents(new Date(simNow()), loc.lat, loc.lon), [loc.lat, loc.lon, day, lang]);
  const thisYear = new Date(simNow()).getFullYear();
  const jump = (e: SkyEvent) => jumpTo(e.at, e.target);
  if (!events.length) return null;
  return (
    <>
      <div className="label" role="heading" aria-level={2}>{tt('events.title')}</div>
      <div className="card list">{events.map(e => (
        <div className="item split" key={e.key}>
          <button className="rowhit" onClick={() => withFeature('timeTravel', () => jump(e))}>
            <span className="time num" style={{ width: 62, fontSize: 15 }}>{fmtDay(e.at, e.at.getFullYear() !== thisYear)}</span>
            <span className="grow"><span className="t">{e.title}</span><span className="s num">{e.detail}</span></span>
          </button>
          <Bell m={{ kind: 'event', obj: e.target, at: e.at.getTime(), key: e.key, evKind: e.kind, title: e.title, detail: e.detail }} />
        </div>))}</div>
    </>
  );
}
