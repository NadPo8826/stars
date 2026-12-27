import { getForecast, type Forecast } from './weather';
import { sunAltitude, moonPhaseAngle, bodyDir, altAzOf, mul, skyMatrix, DEG } from './astro';
// Sky alerts (store apps only): notifications the phone shows by itself, with no server involved.
// Each time the app opens, the next week of Space Station passes and the next months of events are worked out for the
// person's place and handed to the phone, replacing whatever was waiting from last time.
import { create } from 'zustand';
import { can, useEntitlements } from './entitlements';
import { showerById, upcomingEvents } from './events';
import { compassName, fmtTime, t } from './i18n';
import { isNative, platform } from './native';
import { ISS_ID, visiblePasses } from './satellites';
import { toast, useApp, type AlertPrefs, type Mark, type RemindChoice } from './store';
import type { ObjId } from './types';

export type AlertKind = keyof AlertPrefs;
/** How long before a Space Station pass the phone is asked to speak up. Phones may deliver a few minutes late, so the text gives the clock time. */
const PASS_LEAD = 15 * 60e3, PASS_DAYS = 7, PASS_MIN_ALT = 30, SHOWER_MIN_RATE = 20, EVENT_MONTHS = 3, CHANNEL = 'sky';

/** How a marked thing is worded. The screens set this, since the names of objects live with them. */
let markText: (m: Mark) => { title: string; sub: string } = () => ({ title: '', sub: '' });
export const setMarkText = (f: typeof markText) => { markText = f; };

const at2030 = (ms: number, daysBack = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysBack, 20, 30); };
/** The usual evening for something: 20:30 that day, or the evening before for something before noon (pre-dawn sights). */
const eveningOf = (ms: number) => at2030(ms, new Date(ms).getHours() < 12 ? 1 : 0);
/** The reminder choice a marked thing gets when the user has not picked one. */
export function defaultRemind(m: Mark): Exclude<RemindChoice, 'off'> {
  if (m.kind === 'pass') return 'm15';
  if (m.kind === 'window') return 'm30';
  if (m.kind === 'back') return m.evening ? 'm30' : 'eve';
  return m.evKind === 'solar' || m.evKind === 'lunar' ? 'h1' : 'eve';
}
/** When the phone reminds of a marked thing for a choice (the user's, else the usual one); null for no reminder. */
export function remindAt(m: Mark, c: RemindChoice = m.remind ?? defaultRemind(m)): Date | null {
  if (c === 'off') return null;
  if (c === 'm15' || c === 'm30') return new Date(m.at - (c === 'm15' ? 15 : 30) * 60e3);
  if (c === 'h1') return new Date(m.at - 3600e3);
  const eve = eveningOf(m.at);
  return c === 'eve' ? eve : new Date(eve.getTime() - 86400e3);
}
/** The choices worth offering for a marked thing: those that come before it does. */
export function remindChoices(m: Mark): RemindChoice[] {
  return (['m15', 'm30', 'h1', 'eve', 'day'] as RemindChoice[]).filter(c => (remindAt({ ...m, remind: c }, c)?.getTime() ?? Infinity) < m.at).concat('off');
}

export interface PlannedAlert { at: Date; title: string; body: string; obj: ObjId | null; when: number; }

/** What happened when the phone was last handed the reminders, for the screens: 'off' when notifications are switched off for the app. */
export const useAlertStatus = create<{ state: 'unknown' | 'off' | 'none' | 'set' }>(() => ({ state: 'unknown' }));

/** Reminders whose usual moment had already gone by when the thing was marked (say, a shower marked at 21:00 whose
 *  reminder is at 20:30 that evening) come once, a minute and a half later, instead of never. Their time is kept so
 *  that opening the app again neither repeats nor loses them. */
const LATE_KEY = 'starloom.lateAlerts', LATE_GAP = 90e3;
const lateTimes = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(LATE_KEY) || '{}') as Record<string, number>; } catch { return {}; } };
function lateAt(key: string, now: number, before: number): number | null {
  const all = lateTimes(), keep: Record<string, number> = {};
  for (const [k, v] of Object.entries(all)) if (v > now - 3 * 86400e3) keep[k] = v;
  const at = keep[key] ?? now + LATE_GAP;
  if (at >= before) return null;
  keep[key] = at; try { localStorage.setItem(LATE_KEY, JSON.stringify(keep)); } catch { /* storage may be blocked */ }
  return at;
}

/** Everything worth a notification from now on, for the place and the switches in the app's state. */
export function plannedAlerts(now = new Date()): PlannedAlert[] {
  const { alerts, location: { lat, lon } } = useApp.getState(), out: PlannedAlert[] = [], soon = now.getTime() + 60e3;
  if (alerts.iss) for (const p of visiblePasses(ISS_ID, now, PASS_DAYS * 24, lat, lon)) {
    if (p.maxAlt < PASS_MIN_ALT) continue;
    out.push({ at: new Date(p.start.getTime() - PASS_LEAD), when: p.start.getTime(), obj: ISS_ID, title: t('alert.issTitle', { time: fmtTime(p.start) }),
      body: t('alert.issBody', { min: Math.max(1, Math.round((p.end.getTime() - p.start.getTime()) / 60e3)), alt: Math.round(p.maxAlt), dir: compassName(p.azAtPeak) }) });
  }
  if (alerts.showers || alerts.events) for (const e of upcomingEvents(now, lat, lon, EVENT_MONTHS)) {
    const evening = new Date(e.at.getFullYear(), e.at.getMonth(), e.at.getDate(), 20, 30);
    if (e.kind === 'shower') { if (alerts.showers && (showerById(String(e.target).slice(7))?.zhr ?? 0) >= SHOWER_MIN_RATE) out.push({ at: evening, when: e.at.getTime(), obj: e.target, title: t('alert.tonight', { title: e.title }), body: e.detail }); }
    else if (e.kind === 'planet' && alerts.events) out.push({ at: evening, when: evening.getTime(), obj: e.target, title: t('alert.tonight', { title: e.title }), body: e.detail });
    else if ((e.kind === 'solar' || e.kind === 'lunar') && alerts.events) out.push({ at: new Date(e.at.getTime() - 3600e3), when: e.at.getTime(), obj: e.target, title: t('alert.at', { title: e.title, time: fmtTime(e.at) }), body: e.detail });
  }
  // What the user marked with the bell. Skipped where one of the switches above already covers the same moment.
  // Only a switch alert still to come counts: one whose moment has gone by covers nothing.
  const covered = (m: Mark) => out.some(a => a.at.getTime() > soon && a.obj === m.obj && Math.abs(a.when - m.at) < (m.kind === 'pass' ? 5 * 60e3 : 86400e3));
  const marked = out.length;
  for (const m of useApp.getState().marks) {
    // A time the user picked themselves is kept even where a switch alert covers the same thing.
    if (m.at < soon || m.remind === 'off' || (!m.remind && covered(m))) continue;
    const { title, sub } = markText(m), day = new Date(m.at), at = remindAt(m)!;
    out.push({ at, when: m.at, obj: m.obj, title: m.kind === 'pass' ? t('alert.markPass', { name: title, time: fmtTime(day) }) : title, body: sub });
    // Too late for the usual reminder but the thing itself is still ahead: remind once, shortly.
    const a = out[out.length - 1];
    if (out.length > marked && a.at.getTime() <= soon) { const at = lateAt(`${m.kind}|${m.obj}|${m.key ?? ''}|${m.at}`, now.getTime(), m.at); if (at) a.at = new Date(at); }
  }
  // Where the user picked a time (or no reminder) for something a switch also announces, their choice replaces the switch's alert.
  const picked = useApp.getState().marks.filter(m => m.remind), mine = (a: PlannedAlert, i: number) => i < marked && picked.some(m => a.obj === m.obj && Math.abs(a.when - m.at) < (m.kind === 'pass' ? 5 * 60e3 : 86400e3));
  return out.filter((a, i) => a.at.getTime() > soon && !mine(a, i)).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 40);
}

// The plugin object must not be the value an async function resolves to: a promise would call its `then`, which the native side rejects.
const plugin = async () => ({ LN: (await import('@capacitor/local-notifications')).LocalNotifications });

export function clearNights(f:Forecast,lat:number,lon:number,limit:number,now=Date.now()):PlannedAlert[]{
  const nights=new Set<string>(),out:PlannedAlert[]=[];
  for(const h of f.hours){
    const d=new Date(h.t),at=new Date(h.t-1800000),night=d.toDateString();
    if(+at<now+60000 || h.t>now+72*3600000 || at.getHours()<7 || at.getHours()>=23 || nights.has(night) || h.cloud>limit || sunAltitude(d,lat,lon)>-12)continue;
    const moon=bodyDir('moon',d,lat,lon);
    if(moon && altAzOf(mul(skyMatrix(d,lat,lon),moon)).alt>0 && (1-Math.cos(moonPhaseAngle(d)*DEG))/2>0.35)continue;
    nights.add(night);
    out.push({at,when:h.t,obj:null,title:t('alert.clear'),body:t('alert.clearBody',{time:fmtTime(d),cloud:Math.round(h.cloud)})});
  }
  return out;
}

let running: Promise<void> | null = null, again = false;
async function reschedule() {
  if(document.hidden && can('alerts'))return;
  const { LN } = await plugin(), waiting = (await LN.getPending()).notifications;
  if (waiting.length) await LN.cancel({ notifications: waiting.map(n => ({ id: n.id })) });
  const a = useApp.getState().alerts, status = useAlertStatus.setState;
  if (!(a.clear || a.iss || a.showers || a.events || useApp.getState().marks.length) || !can('alerts')) return status({ state: 'none' });
  if ((await LN.checkPermissions()).display !== 'granted') return status({ state: 'off' });
  let list = plannedAlerts();
  if(a.clear && document.visibilityState==='visible'){
    const {location:{lat,lon},cloudLimit}=useApp.getState();
    const forecast=await Promise.race([getForecast(lat,lon),new Promise<null>(r=>setTimeout(()=>r(null),4500))]);
    if(forecast && forecast.expires>Date.now())list=[...list,...clearNights(forecast,lat,lon,cloudLimit)].sort((a,b)=>+a.at-+b.at).slice(0,60);
  }
  if(!can('alerts'))return;
  if (!list.length) return status({ state: 'none' });
  if (platform === 'android') await LN.createChannel({ id: CHANNEL, name: t('alert.channel'), importance: 3, visibility: 1, lightColor: '#F2C879' });
  await LN.schedule({ notifications: list.map((p, i) => ({ id: 100 + i, title: p.title, body: p.body, largeBody: p.body, channelId: CHANNEL, smallIcon: 'ic_stat_star', iconColor: '#F2C879',
    schedule: { at: p.at, allowWhileIdle: true }, extra: { obj: p.obj, when: p.when } })) });
  status({ state: 'set' });
}

/** Replaces the waiting notifications with a fresh set. Safe to call often: calls made while one is running are folded into a single rerun. */
export function refreshAlerts(): Promise<void> {
  if (!isNative) return Promise.resolve();
  if (running) { again = true; return running; }
  running = reschedule().catch(() => undefined).then(() => { running = null; if (again) { again = false; return refreshAlerts(); } });
  return running;
}
let timer = 0;
/** The same, a moment later: for changes that come in bursts (place, language, purchase). */
export function refreshAlertsSoon() { if (!isNative) return; window.clearTimeout(timer); timer = window.setTimeout(() => void refreshAlerts(), 2500); }

/** After the user marks something: asks the phone for permission to remind them (the first time), then plans the reminders.
 *  Does nothing on the web, or without Plus, where there are no reminders. */
export async function askForAlerts(): Promise<boolean> {
  if (!isNative || !can('alerts')) return true;
  let ok = true;
  try { const { LN } = await plugin(); let p = await LN.checkPermissions(); if (p.display !== 'granted') p = await LN.requestPermissions(); ok = p.display === 'granted'; } catch { /* no reminders then */ }
  refreshAlertsSoon();
  return ok;
}

/** Opens this app's page in the phone's settings, where notifications can be switched back on.
 *  Once someone has said no, the phone never asks again, so this is the only way back. */
export async function openNotificationSettings() {
  try {
    const { NativeSettings, AndroidSettings, IOSSettings } = await import('capacitor-native-settings');
    // On iPhone only the app's own page is allowed (Notifications is one tap inside it).
    await NativeSettings.open({ optionAndroid: AndroidSettings.AppNotification, optionIOS: IOSSettings.App });
  } catch { /* nothing to open */ }
}
/** The toast shown when notifications are off, with a button to the phone's settings. */
export function toastNotificationsOff(msg: string) { toast(msg, 8000, { label: t('alert.openSettings'), run: () => void openNotificationSettings() }); }

/** Switches one kind of alert on or off. Switching on asks the phone for permission the first time; false means it said no. */
export async function setAlert(kind: AlertKind, on: boolean): Promise<boolean> {
  if (!isNative) return false;
  if (on) {
    try { const { LN } = await plugin(); let p = await LN.checkPermissions(); if (p.display !== 'granted') p = await LN.requestPermissions(); if (p.display !== 'granted') return false; }
    catch { return false; }
  }
  useApp.setState(s => ({ alerts: { ...s.alerts, [kind]: on } })); refreshAlertsSoon();
  return true;
}

/** Keeps the alerts current, and opens the right object when a notification is tapped. */
export async function initAlerts(open: (obj: ObjId, when: number) => void) {
  if (!isNative) return;
  useApp.subscribe((s, prev) => { if (s.cloudLimit !== prev.cloudLimit || s.location !== prev.location || s.lang !== prev.lang || s.marks !== prev.marks) refreshAlertsSoon(); });
  useEntitlements.subscribe((s, prev) => { if (s.tier !== prev.tier) refreshAlertsSoon(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshAlertsSoon(); });
  try {
    const { LN } = await plugin();
    await LN.addListener('localNotificationActionPerformed', a => { const x = a.notification.extra as { obj?: ObjId; when?: number } | undefined; if (x?.obj) open(x.obj, Number(x.when) || Date.now()); });
  } catch { /* alerts still arrive; tapping one just opens the app */ }
}
