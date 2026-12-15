// "Saved" tab: objects the user marked with a heart, and the pages opened most recently.
import { useState } from 'react';
import { can, openPaywall, useEntitlements, withFeature } from '../core/entitlements';
import { isNative } from '../core/native';
import { openTab, push, useApp, type Mark } from '../core/store';
import { compassShort, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import type { ObjId } from '../core/types';
import { Chevron, hiddenHint, objInfo, orbStyle, useTick, type ObjInfo } from './common';
import { jumpTo } from './ComingUp';
import { Icon } from './icons';
import { Bell, dayTime, markLines, SkyIcon } from './marks';
import { createPortal } from 'react-dom';
import { defaultRemind, openNotificationSettings, remindAt, remindChoices, useAlertStatus } from '../core/alerts';
import { setMarkRemind, type RemindChoice } from '../core/store';

function Rows({ ids }: { ids: ObjId[] }) {
  const infos = ids.map(id => objInfo(id)).filter((x): x is ObjInfo => !!x);
  return (
    <div className="card list">
      {infos.map(info => (
        <button className={'item' + (info.up ? '' : ' below')} key={info.obj.id} onClick={() => push({ name: 'object', id: info.obj.id })}>
          <span className="orb" style={{ ...orbStyle(info.obj.kind === 'star' ? info.obj.bv ?? 0.6 : 0.5), width: 36, height: 36, borderRadius: 18, flex: 'none' }} />
          <span className="grow"><span className="t">{info.name}</span><span className="s">{info.kindLine}</span></span>
          <span className="end num">{info.up ? <>{compassShort(info.az)}<br />{t('sky.up', { alt: Math.round(info.alt) })}</> : hiddenHint(info)}</span>
          <Chevron />
        </button>
      ))}
    </div>
  );
}

/** Under a marked thing: when the phone will remind of it. Tapping it opens the choice of when. */
function RemindTag({ m, now, pick }: { m: Mark; now: number; pick: () => void }) {
  const tt = useT(), at = remindAt(m);
  if (at && at.getTime() <= now) return null;   // its moment has passed (a late one comes by itself)
  const go = (e: React.SyntheticEvent) => { e.stopPropagation(); e.preventDefault(); pick(); };
  return (
    <span role="button" tabIndex={0} className={'remtag' + (at ? '' : ' off')} onClick={go} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') go(e); }}>
      <Icon name="bell" size={12} />{at ? tt('remind.tag', { when: dayTime(at) }) : tt('remind.off')}
    </span>
  );
}

/** The choice of when to be reminded of one marked thing. */
function RemindSheet({ m, close }: { m: Mark; close: () => void }) {
  const tt = useT(), live = useApp(s => s.marks.find(x => x.kind === m.kind && x.obj === m.obj && x.key === m.key && x.at === m.at)) ?? m;
  const cur = live.remind ?? defaultRemind(live), best = defaultRemind(live), l = markLines(live);
  const choose = (c: RemindChoice) => { setMarkRemind(live, c === best ? undefined : c); close(); };
  return (
    <div className="modal" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="remsheet" role="dialog" aria-label={tt('remind.title')}>
        <div><h2>{tt('remind.title')}</h2><p className="muted">{l.title} · {dayTime(new Date(live.at))}</p></div>
        {remindChoices(live).map(c => { const at = remindAt(live, c); return (
          <button key={c} className={'remopt' + (c === cur ? ' on' : '')} aria-pressed={c === cur} onClick={() => choose(c)}>
            <b>{tt(`remind.${c}` as StringKey)}{c === cur && <Icon name="check" size={16} />}</b>
            <span className="muted">{at ? dayTime(at) : tt('remind.offHint')}{c === best && at ? ` · ${tt('remind.best')}` : ''}</span>
          </button>); })}
      </div>
    </div>
  );
}

/** What the user marked with the bell: this week's first, then the rest. */
function Events() {
  const tt = useT(), marks = useApp(s => s.marks), plus = can('alerts', useEntitlements(s => s.tier)), now = Date.now(), alerts = useAlertStatus();
  const [picking, setPicking] = useState<Mark | null>(null), reminders = isNative && plus && alerts.state !== 'off';
  const live = marks.filter(m => (m.end ?? m.at) > now - 30 * 60e3), week = live.filter(m => m.at < now + 7 * 86400e3), later = live.filter(m => m.at >= now + 7 * 86400e3);
  // A dated event opens the sky of that moment. Anything else opens the object's own list of times.
  const open = (m: Mark) => { if (m.kind === 'event') withFeature('timeTravel', () => jumpTo(new Date(m.at), m.obj)); else if (m.obj) push({ name: 'when', id: m.obj }); };
  const rows = (list: Mark[]) => (
    <div className="card list">{list.map(m => { const l = markLines(m); return (
      <div className="item split" key={`${m.kind}|${m.obj}|${m.key}|${m.at}`}>
        <button className="rowhit" onClick={() => open(m)}>
          <SkyIcon sky={l.sky} />
          <span className="grow"><span className="t">{l.title}{l.tag && <span className="tag">{l.tag}</span>}</span><span className="s num">{l.sub}</span>
            {reminders && <RemindTag m={m} now={now} pick={() => setPicking(m)} />}</span>
        </button>
        <Bell m={m} />
      </div>); })}</div>
  );
  if (!live.length) return (
    <div className="card padded" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
      <span className="gold"><Icon name="bell" size={30} /></span>
      <p className="soft">{tt('saved.noEvents')}</p>
    </div>
  );
  return (
    <>
      {week.length > 0 && <><div className="label">{tt('saved.week')}</div>{rows(week)}</>}
      {later.length > 0 && <><div className="label">{tt('saved.later')}</div>{rows(later)}</>}
      {!isNative ? <div className="note quiet">{tt('saved.alertsSoon')}</div>
        : plus ? (alerts.state === 'off' ? <button className="quota" onClick={() => void openNotificationSettings()}><Icon name="bell" size={14} /> {tt('saved.alertsOff')} {tt('alert.openSettings')}</button>
          : null)
        : <button className="quota" onClick={() => openPaywall('alerts')}><Icon name="lock" size={14} /> {tt('saved.alertsPlus')}</button>}
      {picking && createPortal(<RemindSheet m={picking} close={() => setPicking(null)} />, document.querySelector('.app') ?? document.body)}
    </>
  );
}

export function SavedScreen() {
  const tt = useT(), favs = useApp(s => s.favs), gifts = useApp(s => s.gifts), recent = useApp(s => s.recent).filter(id => !favs.includes(id)).slice(0, 8);
  const [tab, setTab] = useState<'objects' | 'events'>('objects');
  useTick(5000);
  return (
    <div className="screen">
      <div className="screen-in">
        <h1 style={{ marginInline: 6 }}>{tt('saved.title')}</h1>
        <div className="seg2" role="tablist">
          <button role="tab" aria-selected={tab === 'objects'} className={tab === 'objects' ? 'on' : ''} onClick={() => setTab('objects')}>{tt('saved.objects')}</button>
          <button role="tab" aria-selected={tab === 'events'} className={tab === 'events' ? 'on' : ''} onClick={() => setTab('events')}>{tt('saved.events')}</button>
        </div>
        {tab === 'events' ? <Events /> : <>
        <button className="secondary buy" onClick={() => openTab('find')}><Icon name="sky" size={18} />{tt('buy.title')}<span className="muted" style={{ fontWeight: 400 }}>· {tt('buy.only')}</span></button>
        {gifts.length > 0 && <>
          <div className="label">{tt('gift.mine')}</div>
          <div className="card list">{gifts.map(g => (
            <button className="item" key={g.gid} onClick={() => push({ name: 'gift', gid: g.gid })}>
              <span className="gold" style={{ display: 'inline-flex', width: 36, justifyContent: 'center' }}><Icon name="sky" size={24} /></span>
              <span className="grow"><span className="t">{g.name}</span><span className="s">{objInfo(g.obj)?.realName}{g.received ? ' · ' + tt('gift.received') : ''}{g.scope === 'public' && !g.received ? ' · ' + tt('pub.badge') : ''}</span></span>
              <Chevron />
            </button>))}</div>
        </>}
        {favs.length ? <Rows ids={favs} /> : (
          <div className="card padded" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
            <span className="gold"><Icon name="heart" size={30} /></span>
            <p className="soft">{tt('saved.empty')}</p>
          </div>
        )}
        {recent.length > 0 && <><div className="label">{tt('saved.recent')}</div><Rows ids={recent} /></>}
        </>}
      </div>
    </div>
  );
}
