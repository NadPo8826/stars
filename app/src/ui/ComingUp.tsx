// "Coming up": eclipses, meteor showers and other dated events. Tapping one moves the sky to that moment.
import { withFeature } from '../core/entitlements';
import { useMemo } from 'react';
import { upcomingEvents, type SkyEvent } from '../core/events';
import { goSky, setRate, setSimTime, simNow, toast, useApp } from '../core/store';
import { currentLang, useT } from '../core/i18n';
import { Chevron, skyRef } from './common';

const fmtDay = (d: Date, withYear: boolean) => new Intl.DateTimeFormat(currentLang() === 'he' ? 'he-IL' : currentLang(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).format(d);

export function ComingUp() {
  const tt = useT(), loc = useApp(s => s.location), lang = useApp(s => s.lang), day = Math.floor(simNow() / 86400e3);
  const events = useMemo(() => upcomingEvents(new Date(simNow()), loc.lat, loc.lon), [loc.lat, loc.lon, day, lang]);
  const thisYear = new Date(simNow()).getFullYear();
  const jump = (e: SkyEvent) => {
    setRate(0); setSimTime(e.at.getTime()); goSky(); useApp.setState({ selected: e.target, timePanel: false });
    if (e.target) window.setTimeout(() => skyRef.current?.flyTo(e.target!), 120);
    toast(tt('ev.jumped', { date: fmtDay(e.at, true) }), 5000);
  };
  if (!events.length) return null;
  return (
    <>
      <div className="label" role="heading" aria-level={2}>{tt('events.title')}</div>
      <div className="card list">{events.map(e => (
        <button className="item" key={e.key} onClick={() => withFeature('timeTravel', () => jump(e))}>
          <span className="time num" style={{ width: 62, fontSize: 15 }}>{fmtDay(e.at, e.at.getFullYear() !== thisYear)}</span>
          <span className="grow"><span className="t">{e.title}</span><span className="s num">{e.detail}</span></span>
          <Chevron />
        </button>))}</div>
    </>
  );
}
