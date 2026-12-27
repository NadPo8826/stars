// Tonight's sky tour: the app leads the user from one bright object to the next and tells each one's story, aloud if wanted.
// With the phone's motion sensors it guides with the arrow, so the user finds each stop in the real sky. "Jump there" turns
// the view by itself instead, which is also what happens where there are no sensors.
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { altAzOf, bodyStates, equToVec, mul, nightInfo, skyMatrix, sunAltitude } from '../core/astro';
import { conCentre, type Catalog } from '../core/catalog';
import { getAbout, type About } from '../core/content';
import { push, resetTime, setSimTime, simNow, toast, useApp } from '../core/store';
import { can, openPaywall, useEntitlements } from '../core/entitlements';
import { fmtNum, fmtTime, isRtl, t, useT, loc } from '../core/i18n';
import { headingIsAbsolute, startSensors, stopSensors, vibrate, type SensorStatus } from '../core/sensors';
import type { ObjId } from '../core/types';
import { goodMoment } from '../core/native';
import { DrawerGrip, drawerClass, skyRef, useDrawer, useObjInfo } from './common';
import { Icon } from './icons';
import { GuideArrow, GuideSteps, useGuideReading } from './Overlays';

/** Stops anyone can see before the tour asks for Plus. */
export const FREE_STOPS = 2;
const MIN = 60e3, HOUR = 3600e3;
const PLANETS: ObjId[] = ['planet:venus', 'planet:jupiter', 'planet:saturn', 'planet:mars', 'planet:mercury'];
const FAMOUS_CONS = ['Ori', 'UMa', 'Sco', 'Cyg', 'Leo', 'Cas', 'Sgr', 'Tau', 'Gem', 'Lyr', 'Peg', 'And', 'CMa', 'Boo', 'Vir', 'Cru', 'Cen', 'Car'];

interface TourState {
  themed?: boolean; on: boolean; stops: ObjId[]; i: number; about: Record<string, About>; shifted: boolean; back: 'touch' | 'sensor'; voice: boolean;
  /** The user finds each stop with the phone (true) or the view turns to it by itself (false). */
  follow: boolean;
  /** The motion sensors work here, so following is on offer. */
  canFollow: boolean;
  /** The current stop is in view, so its story is shown. */
  arrived: boolean;
  /** When the last tour ended (performance.now()): a drag that began before it must not count as choosing drag mode. */
  endedAt: number;
}
export const useTour = create<TourState>(() => ({ on: false, stops: [], i: 0, about: {}, shifted: false, back: 'touch', voice: false, follow: false, canFollow: false, arrived: false, endedAt: 0 }));

/** What is worth showing at one moment: the Moon, up to two planets, two bright stars, a famous constellation and a deep-sky showpiece.
 *  Only objects the app has its own text for, and only ones comfortably above the horizon. */
export function planTour(cat: Catalog, date: Date, lat: number, lon: number, about: Record<string, About>): ObjId[] {
  const m = skyMatrix(date, lat, lon), altOf = (ra: number, dec: number) => altAzOf(mul(m, equToVec(ra, dec))).alt;
  const bodies = bodyStates(date, lat, lon), body = (id: ObjId) => bodies.find(b => b.id === id);
  const stops: ObjId[] = [];
  const moon = body('moon'); if (moon && about.moon && altOf(moon.ra, moon.dec) > 10) stops.push('moon');
  stops.push(...PLANETS.map(id => body(id)).filter((b): b is NonNullable<typeof b> => !!b && !!about[b.id] && b.mag < 1.6 && altOf(b.ra, b.dec) > 10).sort((a, b) => a.mag - b.mag).slice(0, 2).map(b => b.id));
  const stars: { id: ObjId; mag: number }[] = [];
  for (const [hip, sn] of Object.entries(cat.starNames)) {
    const id = 'star:' + hip, i = cat.hipIndex.get(+hip);
    if (sn.n && i !== undefined && about[id] && cat.mag[i] < 2.2 && altOf(cat.ra[i], cat.dec[i]) > 20) stars.push({ id, mag: cat.mag[i] });
  }
  stops.push(...stars.sort((a, b) => a.mag - b.mag).slice(0, 2).map(s => s.id));
  const con = FAMOUS_CONS.map(a => cat.conById.get(a)).filter((c): c is NonNullable<typeof c> => !!c && !!about['con:' + c.id]).map(c => ({ id: 'con:' + c.id, alt: altOf(...conCentre(c)) })).filter(c => c.alt > 30).sort((a, b) => b.alt - a.alt)[0];
  if (con) stops.push(con.id);
  const deep = cat.dsos.filter(o => about['dso:' + o.id] && o.mag < 6.5 && altOf(o.ra, o.dec) > 25).sort((a, b) => a.mag - b.mag)[0];
  if (deep) stops.push('dso:' + deep.id);
  return stops;
}

/** Tours on a theme: a fixed list of stops, shown on the nearest night when most of them are up after dark. */
export const THEMES: { id: string; stops: ObjId[]; need?: number }[] = [
  { id: 'winter', stops: ['con:Ori', 'star:27989', 'star:24436', 'dso:M42', 'con:Tau', 'star:21421', 'dso:M45', 'con:CMa', 'star:32349', 'con:Gem', 'star:37826'] },
  { id: 'spring', stops: ['con:UMa', 'star:65378', 'con:Leo', 'star:49669', 'con:Boo', 'star:69673', 'con:Vir', 'star:65474', 'dso:M44'] },
  { id: 'summer', stops: ['con:Lyr', 'star:91262', 'con:Cyg', 'star:102098', 'star:95947', 'con:Aql', 'star:97649', 'con:Sco', 'star:80763', 'con:Sgr', 'dso:M8'] },
  { id: 'autumn', stops: ['con:Peg', 'con:And', 'dso:M31', 'con:Cas', 'con:Per', 'dso:NGC869', 'star:14576', 'star:113368'] },
  { id: 'north', stops: ['con:UMa', 'star:65378', 'con:UMi', 'star:11767', 'con:Cas', 'con:Cep', 'con:Dra'] },
  { id: 'south', stops: ['con:Cru', 'star:60718', 'con:Cen', 'star:71683', 'dso:NGC5139', 'star:30438', 'dso:NGC3372', 'dso:LMC', 'dso:SMC'] },
  { id: 'planets', stops: ['moon', 'planet:mercury', 'planet:venus', 'planet:mars', 'planet:jupiter', 'planet:saturn', 'planet:uranus', 'planet:neptune'], need: 3 },
];
/** Height of a stop above the horizon at one moment, in degrees. */
function altOfStop(cat: Catalog, id: ObjId, date: Date, lat: number, lon: number): number {
  const m = skyMatrix(date, lat, lon), alt = (ra: number, dec: number) => altAzOf(mul(m, equToVec(ra, dec))).alt;
  if (id === 'moon' || id.startsWith('planet:')) { const b = bodyStates(date, lat, lon).find(x => x.id === id); return b ? alt(b.ra, b.dec) : -90; }
  if (id.startsWith('con:')) { const c = cat.conById.get(id.slice(4)); return c ? alt(...conCentre(c)) : -90; }
  if (id.startsWith('star:')) { const i = cat.hipIndex.get(+id.slice(5)); return i === undefined ? -90 : alt(cat.ra[i], cat.dec[i]); }
  if (id.startsWith('dso:')) { const o = cat.dsos.find(x => x.id === id.slice(4)); return o ? alt(o.ra, o.dec) : -90; }
  return -90;
}
/** A good moment after dark on a given day: about an hour and a half into full darkness. */
function darkOf(day: Date, lat: number, lon: number): Date | null {
  const n = nightInfo(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12), lat, lon);
  const dark = n.dusk ?? (n.sunset ? new Date(n.sunset.getTime() + 60 * MIN) : null);
  return dark ? new Date(dark.getTime() + 90 * MIN) : null;
}
/** The nearest night (from `from`, within a year) when most of a theme's stops stand well above the horizon after dark. */
const needOf = (th: { stops: ObjId[]; need?: number }) => th.need ?? Math.max(3, Math.ceil(th.stops.length * 0.6));
function themeNight(cat: Catalog, th: { stops: ObjId[]; need?: number }, from: Date, lat: number, lon: number): Date | null {
  const stops = th.stops, need = needOf(th);
  for (let k = 0; k <= 366; k += k < 14 ? 1 : 4) {
    const when = darkOf(new Date(from.getFullYear(), from.getMonth(), from.getDate() + k), lat, lon); if (!when) continue;
    if (stops.filter(id => altOfStop(cat, id, when, lat, lon) > 15).length >= need) return when;
  }
  return null;
}

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);
let autoTimer = 0;
function hush() { window.clearTimeout(autoTimer); try { synth()?.cancel(); } catch { /* ignore */ } }
/** Reads the current stop aloud with the phone's own voice, then moves on by itself. */
function speak() {
  const s = synth(), tour = useTour.getState(), id = tour.stops[tour.i], text = tour.about[id]?.summary; if (!s || !text) return;
  hush();
  const lang = useApp.getState().lang, u = new SpeechSynthesisUtterance(text.replace(/[־–]/g, ' ').replace(/[״"“”]/g, ''));
  u.lang = lang === 'he' ? 'he-IL' : 'en-GB'; u.rate = 0.95;
  const voice = s.getVoices().find(v => v.lang.toLowerCase().replace('_', '-').startsWith(lang === 'he' ? 'he' : 'en-gb')) ?? s.getVoices().find(v => v.lang.toLowerCase().startsWith(lang === 'he' ? 'he' : 'en'));
  if (voice) u.voice = voice;
  const at = tour.i;
  u.onend = () => { const now = useTour.getState(); if (now.on && now.voice && now.i === at && at < now.stops.length - 1) autoTimer = window.setTimeout(() => tourGo(at + 1), 1400); };
  u.onerror = e => { if (e.error === 'interrupted' || e.error === 'canceled') return; useTour.setState({ voice: false }); toast(t('tour.noVoice')); };
  s.speak(u);
}
export const canSpeak = () => !!synth();
export function toggleVoice() { const on = !useTour.getState().voice; useTour.setState({ voice: on }); if (on) speak(); else hush(); }

/** Brings a stop up: with the phone, the arrow leads to it; otherwise the view turns to it. */
function show(id: ObjId) {
  if (useTour.getState().follow) {
    useTour.setState({ arrived: false });
    if (skyRef.current) skyRef.current.fov = 62;
    useApp.setState({ selected: id, guide: id, mode: 'sensor' });
  } else {
    useTour.setState({ arrived: true });
    useApp.setState({ selected: id, guide: null, mode: 'touch' });
    window.setTimeout(() => skyRef.current?.flyTo(id, id.startsWith('con:') ? 80 : id.startsWith('dso:') ? undefined : 50, 0.22), 80);
  }
}
/** The user has the stop inside the ring: a short buzz, and its story comes up. */
function arrive() {
  const tour = useTour.getState(); if (!tour.on || tour.arrived) return;
  useTour.setState({ arrived: true }); vibrate(60);
  if (tour.voice) window.setTimeout(speak, 500);
}
/** For whoever would rather not search: the view turns to this stop and to the ones after it. */
function jump() { const tour = useTour.getState(); useTour.setState({ follow: false }); show(tour.stops[tour.i]); if (tour.voice) window.setTimeout(speak, 900); }
function followAgain() { const tour = useTour.getState(); hush(); useTour.setState({ follow: true }); show(tour.stops[tour.i]); }
/** Moves the tour to a stop. Past the free stops it needs Plus. */
export function tourGo(i: number) {
  const tour = useTour.getState(); if (!tour.on || i < 0) return;
  if (i >= tour.stops.length) { endTour(); goodMoment(); return; }
  if (tour.themed && i >= FREE_STOPS && !can('tour')) { hush(); useTour.setState({ voice: false }); openPaywall('tour'); return; }
  hush(); useTour.setState({ i }); show(tour.stops[i]);
  if (tour.voice && !tour.follow) window.setTimeout(speak, 900);   // when following, the reading starts on arrival
}
export function endTour() {
  const tour = useTour.getState(); if (!tour.on) return;
  hush();
  if (tour.shifted) resetTime();
  if (tour.back !== 'sensor') stopSensors();
  useApp.setState({ selected: null, guide: null, mode: tour.back === 'sensor' ? 'sensor' : 'touch' });
  useTour.setState({ on: false, voice: false, endedAt: performance.now() });
}

let starting = false;
/** Plans and starts the tour. By day it shows tonight's sky just after dark, and says so. With `night` (any moment of a
 *  day) it shows the sky just after dark on that day instead. Must run from a tap. */
export async function startTour(night?: Date, theme?: string) {
  const s = useApp.getState(), cat = s.catalog; if (!cat || useTour.getState().on || starting) return;
  starting = true;
  try { await begin(s, cat, night, THEMES.find(x => x.id === theme)); } finally { starting = false; }
}
async function begin(s: ReturnType<typeof useApp.getState>, cat: Catalog, night?: Date, theme?: (typeof THEMES)[number]) {
  // Ask for the motion sensors first, while this still counts as the user's tap: iOS shows its prompt only then.
  const sensing: Promise<SensorStatus> = s.mode === 'sensor' ? Promise.resolve('granted') : s.sensor === 'unavailable' ? Promise.resolve('unavailable') : startSensors(q => skyRef.current?.setSensorQuaternion(q));
  const about = await getAbout(s.lang), { lat, lon } = s.location;
  let when = new Date(simNow()), shifted = false;
  if (night) {
    const n = nightInfo(new Date(night.getFullYear(), night.getMonth(), night.getDate(), 12), lat, lon), dark = n.dusk ?? (n.sunset ? new Date(n.sunset.getTime() + 60 * MIN) : null);
    if (dark) { when = new Date(dark.getTime() + 20 * MIN); shifted = true; }
  } else if (sunAltitude(when, lat, lon) > -6) {
    let n = nightInfo(when, lat, lon);
    if (n.sunrise && n.sunrise.getTime() < when.getTime()) n = nightInfo(new Date(n.sunrise.getTime() + 12 * HOUR), lat, lon);
    const dark = n.dusk ?? (n.sunset ? new Date(n.sunset.getTime() + 60 * MIN) : null);
    if (dark && dark.getTime() > when.getTime()) { when = new Date(dark.getTime() + 20 * MIN); shifted = true; }
  }
  let stops: ObjId[];
  if (theme) {
    // Tonight (or the night asked for) if the theme is up then; otherwise the nearest night when it is.
    const base = night ?? new Date(simNow()), here = shifted || !night ? when : null;
    const fits = (d: Date) => theme.stops.filter(id => altOfStop(cat, id, d, lat, lon) > 15).length >= needOf(theme);
    const at = here && fits(here) ? here : themeNight(cat, theme, base, lat, lon);
    if (!at) { toast(t('tour.none')); if (s.mode !== 'sensor') void sensing.then(stopSensors); return; }
    if (at.getTime() !== when.getTime()) { when = at; shifted = true; if (!night) night = at; }
    stops = theme.stops.filter(id => about[id] && altOfStop(cat, id, when, lat, lon) > 10);
  } else stops = planTour(cat, when, lat, lon, about);
  if (stops.length < 3) { toast(t('tour.none')); if (s.mode !== 'sensor') void sensing.then(stopSensors); return; }
  useApp.setState({ ar: false, stack: [], timePanel: false, guide: null, selected: null });
  const status = await sensing, follow = status === 'granted';
  if (shifted) setSimTime(when.getTime());
  useApp.setState({ sensor: status });
  useTour.setState({ on: true, themed: !!theme, stops, i: 0, about, shifted, back: s.mode, voice: false, follow, canFollow: follow });
  show(stops[0]);
  const notes = [shifted ? (night ? t('tour.shiftedOn', { date: new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long' }).format(when), time: fmtTime(when) }) : t('tour.shifted', { time: fmtTime(when) })) : '', !follow ? t('tour.noSensor') : !headingIsAbsolute ? t('sky.calibrate') : ''].filter(Boolean);
  notes.forEach((n, k) => window.setTimeout(() => { if (useTour.getState().on) toast(n, 4200); }, k * 4500));
}

/** How near the centre ring counts as found, in degrees. A constellation is wide, so it gets more room. */
const reachOf = (id: ObjId) => (id.startsWith('con:') ? 9 : 4);

/** The card over the sky while the tour runs. */
export function TourOverlay({ hidden = false }: { hidden?: boolean }) {
  const id = useTour(s => (s.on ? s.stops[s.i] : null)), follow = useTour(s => s.follow);
  // Folding the card is kept from stop to stop, and while a stop's details are open on top.
  const d = useDrawer();
  useEffect(() => () => { if (useTour.getState().on) endTour(); }, []);
  return id && !hidden ? <TourCard key={id + (follow ? ':follow' : ':jump')} id={id} d={d} /> : null;
}

function TourCard({ id, d }: { id: ObjId; d: ReturnType<typeof useDrawer> }) {
  const tt = useT(), tour = useTour(), plus = can('tour', useEntitlements(s => s.tier)), info = useObjInfo(id), g = useGuideReading(), text = useRef<HTMLDivElement>(null);
  const seeking = tour.follow && !tour.arrived, reach = reachOf(id), inRing = !!g && g.sep < reach;
  useEffect(() => { if (seeking && inRing) arrive(); }, [seeking, inRing]);
  useEffect(() => { if (text.current) text.current.scrollTop = 0; }, [tour.arrived]);
  const last = tour.i === tour.stops.length - 1, locked = !!tour.themed && !plus && tour.i + 1 >= FREE_STOPS && !last;
  return (
    <>
      {seeking && <GuideArrow g={g} reach={reach} />}
      <section className={'panel glass ov-tour' + (tour.follow ? ' follow' : '') + drawerClass(d)} aria-label={tt('tour.title')}>
        <DrawerGrip d={d} />
        <div className="ov-head">
          <div>
            <div className="eyebrow">{tt('tour.stop', { n: fmtNum(tour.i + 1), max: fmtNum(tour.stops.length) })}</div>
            <h2 className="ov-name">{info?.name}</h2>
            <div className="muted fine">{info?.kindLine}</div>
          </div>
          <div className="ov-acts">
            {!seeking && <button className="round glass" aria-label={tt('obj.details')} onClick={() => { hush(); useTour.setState({ voice: false }); push({ name: 'object', id }); }}><Icon name="info" size={18} /></button>}
            <button className="round glass" aria-label={tt('tour.end')} onClick={endTour}><Icon name="close" size={18} /></button>
          </div>
        </div>
        {seeking
          ? <><GuideSteps g={g} found={false} /><p className="ov-note muted" role="status">{tt('tour.find')}</p></>
          : <div className="tour-text" ref={text} aria-live="polite"><p>{tour.about[id]?.summary}</p></div>}
        <div className="tour-dots" aria-hidden="true">{tour.stops.map((s, k) => <i key={s} className={k === tour.i ? 'on' : k < tour.i ? 'done' : ''} />)}</div>
        {!tour.follow && tour.canFollow && <button className="quota tour-switch" onClick={followAgain}><Icon name="compass" size={14} /> {tt('tour.follow')}</button>}
        <div className="tour-actions drawer-keep">
          <button className="round glass" aria-label={tt('tour.prev')} disabled={tour.i === 0} onClick={() => tourGo(tour.i - 1)}><Icon name="back" size={18} flip={isRtl()} /></button>
          {seeking
            ? <button className="chip glass" onClick={jump}><Icon name="go" size={16} />{tt('tour.jump')}</button>
            : canSpeak() && <button className={'chip glass' + (tour.voice ? ' on' : '')} aria-pressed={tour.voice} onClick={toggleVoice}><Icon name={tour.voice ? 'pause' : 'play'} size={16} />{tt(tour.voice ? 'tour.quiet' : 'tour.listen')}</button>}
          <button className="primary" onClick={() => tourGo(tour.i + 1)}>{locked && <Icon name="lock" size={16} />}{tt(last ? 'tour.finish' : 'tour.next')}</button>
        </div>
      </section>
    </>
  );
}
