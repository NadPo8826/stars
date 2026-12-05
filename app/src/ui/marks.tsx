// Shared pieces for things in the sky that have a time: how a day and an hour are worded ("This evening 17:42"),
// the small icon for how light the sky is, and the bell that marks something for the Events list under Saved.
import { refreshAlertsSoon, askForAlerts, setMarkText, toastNotificationsOff } from '../core/alerts';
import { fmtTime, loc, t, useT } from '../core/i18n';
import { ISS_ID } from '../core/satellites';
import { markOf, toast, toggleMark, useApp, type Mark } from '../core/store';
import type { ObjId } from '../core/types';
import { objInfo, satLabel } from './common';
import { Icon } from './icons';

const DAY = 86400e3;
const daysApart = (at: Date, now: Date) => Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / DAY);
const longDate = (at: Date) => new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long' }).format(at);
/** The day something happens, in everyday words: this evening, tomorrow, the weekday within a week, otherwise the date. */
export function dayWord(at: Date, now = new Date(), byHour = true): string {
  const d = daysApart(at, now), h = at.getHours();
  if (d === 0) return t(!byHour ? 'when.today' : h >= 17 ? 'when.evening' : h < 5 ? 'when.tonight' : 'when.today');
  if (d === 1) return t('when.tomorrow');
  return d > 1 && d < 7 ? new Intl.DateTimeFormat(loc(), { weekday: 'short' }).format(at) : longDate(at);
}
export const dayTime = (at: Date, now = new Date()) => `${dayWord(at, now)} ${fmtTime(at)}`;

export type SkyKind = 'dark' | 'dusk' | 'dawn' | 'day' | 'cal';
const SKY_ICON: Record<SkyKind, string> = { dark: 'moon', dusk: 'sunset', dawn: 'sunrise', day: 'sun', cal: 'cal' };
/** How light the sky is at that moment: dark, twilight in the evening or the morning, or daylight. */
export function SkyIcon({ sky, size = 20 }: { sky: SkyKind; size?: number }) {
  return <span className={'skyic ' + sky} aria-hidden="true"><Icon name={SKY_ICON[sky]} size={size} /></span>;
}

/** The two big stations are bright enough for the height of a pass to say how striking it will be. */
const BIG = new Set<ObjId>([ISS_ID, 'sat:48274']);
export const passTag = (id: ObjId, alt: number) => (!BIG.has(id) ? null : alt >= 60 ? t('when.veryBright') : alt >= 35 ? t('when.bright') : null);

/** What a marked thing says in the Events list (and in a reminder). */
export function markLines(m: Mark, now = new Date()): { title: string; sub: string; sky: SkyKind; tag: string | null } {
  const name = m.obj ? objInfo(m.obj)?.name ?? (m.obj.startsWith('sat:') ? satLabel(m.obj) : '') : '', at = new Date(m.at), end = new Date(m.end ?? m.at);
  if (m.kind === 'pass') return { title: name, sub: t('mark.pass', { when: dayTime(at, now), min: Math.max(1, Math.round((end.getTime() - m.at) / 60e3)), alt: Math.round(m.alt ?? 0) }), sky: m.sky ?? 'dark', tag: m.obj ? passTag(m.obj, m.alt ?? 0) : null };
  if (m.kind === 'window') return { title: name, sub: t('mark.window', { when: `${dayWord(at, now)} ${t('when.fromTo', { from: fmtTime(at), to: fmtTime(end) })}` }), sky: m.sky ?? 'dark', tag: null };
  if (m.kind === 'back') return { title: name, sub: t(m.evening ? 'mark.backEvening' : 'mark.backDawn', { date: dayWord(at, now, false) }), sky: m.evening ? 'dusk' : 'dawn', tag: null };
  return { title: m.title ?? '', sub: [dayWord(at, now, false), m.detail].filter(Boolean).join(' · '), sky: m.evKind === 'solar' ? 'day' : 'dark', tag: null };
}
setMarkText(m => { const l = markLines(m); return { title: l.title, sub: l.sub }; });

/** The bell: marks one thing, or takes the mark off. */
export function Bell({ m }: { m: Mark }) {
  const tt = useT(), on = useApp(s => !!markOf(s.marks, m));
  const press = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = toggleMark(m); toast(tt(now ? 'mark.saved' : 'mark.removed'), 2600);
    if (now) void askForAlerts().then(ok => { if (!ok) toastNotificationsOff(tt('alert.deniedMark')); }); else refreshAlertsSoon();
  };
  return <button className={'bell' + (on ? ' on' : '')} aria-pressed={on} aria-label={tt(on ? 'mark.off' : 'mark.on')} onClick={press}><Icon name="bell" size={19} /></button>;
}
