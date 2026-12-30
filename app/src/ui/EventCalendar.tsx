import { useMemo, useState } from 'react';
import { exportEvent } from '../core/calendar';
import { monthEvents } from '../core/events';
import { fmtTime, isRtl, loc, useT } from '../core/i18n';
import { pop, simNow, toast, useApp } from '../core/store';
import { assetUrl } from '../core/catalog';
import { BackButton } from './common';
import { jumpTo } from './ComingUp';
import { Icon } from './icons';
import { Bell } from './marks';
import { ObjPicture } from './Pictures';

export function EventCalendar({ at }: { at: number }) {
  const tt = useT(), { lat, lon } = useApp(s => s.location), lang = useApp(s => s.lang);
  // Start on the next event from the selected night, including across a month boundary.
  const [initial] = useState(() => {
    const from = Math.max(at, simNow());
    const d = new Date(from);
    for (const offset of [0, 1]) {
      const m = new Date(d.getFullYear(), d.getMonth() + offset, 1);
      const next = monthEvents(m, lat, lon).find(e => e.at.getTime() >= from);
      if (next) return { month: m, day: next.at.getDate() };
    }
    return { month: new Date(d.getFullYear(), d.getMonth(), 1), day: null };
  });
  const [expanded, setExpanded] = useState(false);
  const [anchor, setAnchor] = useState(() => new Date(initial.month.getFullYear(), initial.month.getMonth(), initial.day ?? 1));
  const [filtered, setFiltered] = useState(initial.day !== null);
  // Use local calendar dates rather than 24-hour offsets across daylight saving changes.
  const date = (d: number, shift = 0) => new Date(anchor.getFullYear(), anchor.getMonth() + shift, d);
  const start = expanded ? date(1) : date(anchor.getDate() - anchor.getDay());
  const days = expanded ? date(0, 1).getDate() : 7;
  const dates = Array.from({ length: days }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const last = dates[days - 1];
  const monthStart = new Date(start.getFullYear(), start.getMonth(), 1).getTime();
  const monthEnd = new Date(last.getFullYear(), last.getMonth(), 1).getTime();
  const events = useMemo(() => {
    const list = monthEvents(new Date(monthStart), lat, lon);
    if (monthStart !== monthEnd) list.push(...monthEvents(new Date(monthEnd), lat, lon));
    return list;
  }, [monthStart, monthEnd, lat, lon, lang]);
  const end = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  const visible = events.filter(e => filtered ? e.at.toDateString() === anchor.toDateString()
    : e.at >= start && e.at < end);
  const move = (offset: number) => {
    setAnchor(expanded ? date(1, offset) : date(anchor.getDate() + offset * 7));
    setFiltered(false);
  };
  const heading = monthStart === monthEnd
    ? start.toLocaleDateString(loc(), { month: 'long', year: 'numeric' })
    : [start, last].map(d => d.toLocaleDateString(loc(), { month: 'short', year: 'numeric' })).join(' – ');
  const weekday = new Intl.DateTimeFormat(loc(), { weekday: 'short' });
  return <div className="screen solid"><div className="screen-in tight">
    <div className="head"><BackButton onClick={pop} /><h1>{tt('calendar.title')}</h1></div>
    <div className="card month">
      <div className="month-head">
        <button aria-label={tt(expanded ? 'calendar.prev' : 'calendar.prevWeek')} onClick={() => move(-1)}><Icon name="back" flip={isRtl()} /></button>
        <h2 aria-live="polite">{heading}</h2>
        <button aria-label={tt(expanded ? 'calendar.next' : 'calendar.nextWeek')} onClick={() => move(1)}><Icon name="fwd" flip={isRtl()} /></button>
      </div>
      <div className="month-grid">
        {Array.from({ length: 7 }, (_, i) => <span key={i}>{weekday.format(date(1 - date(1).getDay() + i))}</span>)}
        {dates.map((d, i) => {
          const titles = events.filter(e => e.at.toDateString() === d.toDateString()).map(e => e.title);
          const selected = filtered && d.getTime() === anchor.getTime();
          const label = d.toLocaleDateString(loc(), { month: 'long', day: 'numeric' });
          return <button key={d.getTime()} style={i ? undefined : { gridColumnStart: start.getDay() + 1 }}
            aria-pressed={selected} aria-label={[label, ...titles].join(' · ')}
            onClick={() => { setAnchor(d); setFiltered(!selected); }}>
            {d.getDate()}{titles.length > 0 && <i />}</button>;
        })}
      </div>
      <button className="period-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {tt(expanded ? 'calendar.week' : 'calendar.month')}<Icon name="down" size={16} />
      </button>
    </div>
    {filtered && <button className="more" onClick={() => setFiltered(false)}>{tt('common.seeAll')}</button>}
    {!visible.length && <p role="status">{tt(filtered ? 'calendar.none' : 'calendar.emptyPeriod')}</p>}
    {visible.map(e => <section className={'card calendar-event ' + e.kind} key={e.at.toISOString() + e.key}>
      <button onClick={() => jumpTo(e.at, e.target)}>
        {e.kind === 'shower' ? <span className="meteor" aria-hidden="true" style={{ backgroundImage: `url("${assetUrl('data/milkyway.jpg')}")` }}><i /><i /><i /></span>
          : e.target ? <span className="pic"><ObjPicture id={e.target} /></span> : <span className="new-moon" />}
        <span><b>{e.title}</b><small>{e.at.toLocaleDateString(loc(), { day: 'numeric', month: 'long' })} · {fmtTime(e.at)}</small></span>
      </button>
      <p>{e.detail}</p>
      <div className="event-acts"><button className="secondary" onClick={() => void exportEvent(e).catch(() => toast(tt('calendar.error')))}>
        <Icon name="cal" size={16} />{tt('calendar.add')}
      </button>
      <Bell m={{ kind: 'event', obj: e.target, at: e.at.getTime(), key: e.key, evKind: e.kind, title: e.title, detail: e.detail }} /></div>
    </section>)}
  </div></div>;
}
