// Tonight's sky tour: the app flies from one bright object to the next and tells each one's story, aloud if wanted.
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { altAzOf, bodyStates, equToVec, mul, nightInfo, skyMatrix, sunAltitude } from '../core/astro';
import type { Catalog } from '../core/catalog';
import { getAbout, type About } from '../core/content';
import { resetTime, setSimTime, simNow, toast, useApp } from '../core/store';
import { can, openPaywall, useEntitlements } from '../core/entitlements';
import { fmtNum, fmtTime, isRtl, t, useT } from '../core/i18n';
import type { ObjId } from '../core/types';
import { skyRef, useObjInfo } from './common';
import { Icon } from './icons';

/** Stops anyone can see before the tour asks for Plus. */
export const FREE_STOPS = 2;
const MIN = 60e3, HOUR = 3600e3;
const PLANETS: ObjId[] = ['planet:venus', 'planet:jupiter', 'planet:saturn', 'planet:mars', 'planet:mercury'];
const FAMOUS_CONS = ['Ori', 'UMa', 'Sco', 'Cyg', 'Leo', 'Cas', 'Sgr', 'Tau', 'Gem', 'Lyr', 'Peg', 'And', 'CMa', 'Boo', 'Vir', 'Cru', 'Cen', 'Car'];

interface TourState { on: boolean; stops: ObjId[]; i: number; about: Record<string, About>; shifted: boolean; back: 'touch' | 'sensor'; voice: boolean; }
export const useTour = create<TourState>(() => ({ on: false, stops: [], i: 0, about: {}, shifted: false, back: 'touch', voice: false }));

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
  const con = FAMOUS_CONS.map(a => cat.conById.get(a)).filter((c): c is NonNullable<typeof c> => !!c && !!about['con:' + c.id]).map(c => ({ id: 'con:' + c.id, alt: altOf(c.c[0], c.c[1]) })).filter(c => c.alt > 30).sort((a, b) => b.alt - a.alt)[0];
  if (con) stops.push(con.id);
  const deep = cat.dsos.filter(o => about['dso:' + o.id] && o.mag < 6.5 && altOf(o.ra, o.dec) > 25).sort((a, b) => a.mag - b.mag)[0];
  if (deep) stops.push('dso:' + deep.id);
  return stops;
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

function show(id: ObjId) {
  useApp.setState({ selected: id });
  window.setTimeout(() => skyRef.current?.flyTo(id, id.startsWith('con:') ? 80 : id.startsWith('dso:') ? undefined : 50, 0.22), 80);
}
/** Moves the tour to a stop. Past the free stops it needs Plus. */
export function tourGo(i: number) {
  const tour = useTour.getState(); if (!tour.on || i < 0) return;
  if (i >= tour.stops.length) { endTour(); return; }
  if (i >= FREE_STOPS && !can('tour')) { hush(); useTour.setState({ voice: false }); openPaywall('tour'); return; }
  hush(); useTour.setState({ i }); show(tour.stops[i]);
  if (tour.voice) window.setTimeout(speak, 900);
}
export function endTour() {
  const tour = useTour.getState(); if (!tour.on) return;
  hush();
  if (tour.shifted) resetTime();
  const s = useApp.getState();
  useApp.setState({ selected: null, mode: tour.back === 'sensor' && s.sensor === 'granted' ? 'sensor' : 'touch' });
  useTour.setState({ on: false, voice: false });
}

/** Plans and starts the tour. By day it shows tonight's sky just after dark, and says so. */
export async function startTour() {
  const s = useApp.getState(), cat = s.catalog; if (!cat || useTour.getState().on) return;
  const about = await getAbout(s.lang), { lat, lon } = s.location;
  let when = new Date(simNow()), shifted = false;
  if (sunAltitude(when, lat, lon) > -6) {
    let n = nightInfo(when, lat, lon);
    if (n.sunrise && n.sunrise.getTime() < when.getTime()) n = nightInfo(new Date(n.sunrise.getTime() + 12 * HOUR), lat, lon);
    const dark = n.dusk ?? (n.sunset ? new Date(n.sunset.getTime() + 60 * MIN) : null);
    if (dark && dark.getTime() > when.getTime()) { when = new Date(dark.getTime() + 20 * MIN); shifted = true; }
  }
  const stops = planTour(cat, when, lat, lon, about);
  if (stops.length < 3) { toast(t('tour.none')); return; }
  if (shifted) { setSimTime(when.getTime()); toast(t('tour.shifted', { time: fmtTime(when) }), 4200); }
  useTour.setState({ on: true, stops, i: 0, about, shifted, back: s.mode, voice: false });
  useApp.setState({ mode: 'touch', ar: false, stack: [], timePanel: false, guide: null });
  show(stops[0]);
}

/** The card over the sky while the tour runs. */
export function TourOverlay() {
  const tt = useT(), tour = useTour(), plus = can('tour', useEntitlements(s => s.tier)), id = tour.on ? tour.stops[tour.i] : null, info = useObjInfo(id), text = useRef<HTMLDivElement>(null);
  useEffect(() => { if (text.current) text.current.scrollTop = 0; }, [id]);
  useEffect(() => () => { if (useTour.getState().on) endTour(); }, []);
  if (!tour.on || !id) return null;
  const last = tour.i === tour.stops.length - 1, locked = !plus && tour.i + 1 >= FREE_STOPS && !last;
  return (
    <section className="panel glass ov-tour" aria-label={tt('tour.title')}>
      <div className="ov-head">
        <div>
          <div className="eyebrow">{tt('tour.stop', { n: fmtNum(tour.i + 1), max: fmtNum(tour.stops.length) })}</div>
          <h2 className="ov-name">{info?.name}</h2>
          <div className="muted fine">{info?.kindLine}</div>
        </div>
        <button className="round glass" aria-label={tt('tour.end')} onClick={endTour}><Icon name="close" size={18} /></button>
      </div>
      <div className="tour-text" ref={text} aria-live="polite"><p>{tour.about[id]?.summary}</p></div>
      <div className="tour-dots" aria-hidden="true">{tour.stops.map((s, k) => <i key={s} className={k === tour.i ? 'on' : k < tour.i ? 'done' : ''} />)}</div>
      <div className="tour-actions">
        <button className="round glass" aria-label={tt('tour.prev')} disabled={tour.i === 0} onClick={() => tourGo(tour.i - 1)}><Icon name="back" size={18} flip={isRtl()} /></button>
        {canSpeak() && <button className={'chip glass' + (tour.voice ? ' on' : '')} aria-pressed={tour.voice} onClick={toggleVoice}><Icon name={tour.voice ? 'pause' : 'play'} size={16} />{tt(tour.voice ? 'tour.quiet' : 'tour.listen')}</button>}
        <button className="primary" onClick={() => tourGo(tour.i + 1)}>{locked && <Icon name="lock" size={16} />}{tt(last ? 'tour.finish' : 'tour.next')}</button>
      </div>
    </section>
  );
}
