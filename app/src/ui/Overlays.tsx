import { Sighting } from './Sighting';
import { recordStep } from '../core/pilot';
// Everything that floats over the live sky: the toast, time travel, the guiding arrow, the camera layer and the paywall.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { isLive, push, resetTime, setRate, setSimTime, setTrim, simNow, stopAlign, stopGuide, toast, useApp } from '../core/store';
import { isSmallBody } from '../core/smallbodies';
import { nightInfo, sunAltitude } from '../core/astro';
import { priceLabel, PRODUCTS, closePaywall, purchases, refreshTier, tierFor, useEntitlements, type PaywallReason } from '../core/entitlements';
import type { StringKey } from '../core/i18n/en';
import { vibrate } from '../core/sensors';
import { fmtDateShort, fmtDuration, fmtNum, fmtTime, isRtl, t, useT } from '../core/i18n';
import type { ObjId } from '../core/types';
import type { Hud } from '../sky/SkyRenderer';
import { DrawerGrip, drawerClass, LegalAgree, objInfo, useDrawer, useHud, useObjInfo, useTick } from './common';
import { Icon } from './icons';
import { APP_STORE_URL } from '../core/native';

// ---------------------------------------------------------------------------------------------------------------
export function Toast() {
  const msg = useApp(s => s.toast), action = useApp(s => s.toastAction);
  if (!msg) return null;
  return (
    <div className="toast" role="status">
      <div className={action ? 'with-action' : undefined}>{msg}
        {action && <button className="link" onClick={() => { useApp.setState({ toast: null, toastAction: null }); action.run(); }}>{action.label}</button>}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------------------------------- time travel
const SPEEDS = [60, 600, 3600, 86400];   // simulated seconds per real second
const SPAN = 720, STEP = 5;              // the dial reaches 12 hours either side of the real now, in 5-minute steps
const TICKS = Array.from({ length: 25 }, (_, h) => `M${h} 0V${h % 3 === 0 ? 10 : 6}`).join('');
let lastSpeed = 600;                     // what Play resumes after a pause

const rateNow = () => useApp.getState().clock.rate;
/** Stops the clock where it is, remembering a running time-lapse so Play can pick it up again. */
function freeze() { const r = rateNow(); if (r !== 0 && r !== 1) lastSpeed = r; setRate(0); }
function jumpTo(ms: number) { freeze(); setSimTime(ms); }
function run(rate: number) { lastSpeed = rate; setRate(rate); }
const nextSpeed = (r: number) => SPEEDS.find(s => s > r) ?? SPEEDS[SPEEDS.length - 1];
const faster = () => run(nextSpeed(rateNow()));
const rewind = () => run(-nextSpeed(-rateNow()));
function playPause() { const r = rateNow(); if (r === 0) run(lastSpeed); else if (r === 1) run(600); else freeze(); }

type Preset = 'sunset' | 'midnight' | 'sunrise';
const PRESETS: Preset[] = ['sunset', 'midnight', 'sunrise'];
/** Tonight's sunset, sunrise and the middle of the night between them, in ms (null where the Sun does not rise or set). */
function tonight(ms: number, lat: number, lon: number): Record<Preset, number | null> {
  let sunset: number | null = null, sunrise: number | null = null;
  try { const n = nightInfo(new Date(ms), lat, lon); sunset = n.sunset?.getTime() ?? null; sunrise = n.sunrise?.getTime() ?? null; } catch { /* no night to offer */ }
  return { sunset, midnight: sunset !== null && sunrise !== null ? (sunset + sunrise) / 2 : null, sunrise };
}

const p2 = (n: number) => String(n).padStart(2, '0');
/** Local time in the form a datetime-local input wants. */
function toLocalInput(ms: number): string {
  const d = new Date(ms), y = d.getFullYear();
  if (!Number.isFinite(y) || y < 1 || y > 9999) return '';
  return `${String(y).padStart(4, '0')}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

export function TimePanel() {
  return useApp(s => s.timePanel) ? <TimeControls /> : null;
}

function TimeControls() {
  const tt = useT(); useTick(500);
  const rate = useApp(s => s.clock).rate, loc = useApp(s => s.location);
  // While the date field is being edited it shows what was typed, not the running clock.
  const [draft, setDraft] = useState<string | null>(null), pick = useRef<HTMLInputElement>(null), uid = useId();
  const now = simNow(), off = now - Date.now(), date = new Date(now), live = isLive(), lapse = rate !== 0 && rate !== 1;
  const hour = Math.floor(now / 3600e3);
  const night = useMemo(() => tonight(hour * 3600e3, loc.lat, loc.lon), [hour, loc.lat, loc.lon]);
  const dir = isRtl() ? 'rtl' : 'ltr';
  const offset = live ? tt('time.live') : Math.abs(off) < 30000 ? tt('common.now') : tt(off > 0 ? 'time.ahead' : 'time.behind', { d: fmtDuration(off) });
  const thumb = Math.max(-SPAN, Math.min(SPAN, Math.round(off / 60000 / STEP) * STEP));
  const editing = draft !== null && document.activeElement === pick.current;
  const act = (f: () => void) => () => { setDraft(null); f(); };
  const preset = (k: Preset) => act(() => { const ms = tonight(simNow(), loc.lat, loc.lon)[k] ?? night[k]; if (ms !== null) jumpTo(ms); });
  const onPick = (v: string) => { setDraft(v); const ms = v ? new Date(v).getTime() : NaN; if (Number.isFinite(ms)) jumpTo(ms); };
  // The panel steps aside so the sky can be watched: while the dial is dragged only the clock and the dial stay,
  // and while time runs only the clock and the player buttons. Nothing moves, the rest just fades and lets touches through.
  const [dragging, setDragging] = useState(false), held = useRef(false), calm = useRef(0);
  const settle = (ms: number) => { held.current = false; window.clearTimeout(calm.current); calm.current = window.setTimeout(() => setDragging(false), ms); };
  const grab = () => {
    held.current = true; window.clearTimeout(calm.current); setDragging(true);
    const up = () => { for (const ev of ['pointerup', 'pointercancel', 'touchend'] as const) window.removeEventListener(ev, up, true); settle(700); };
    for (const ev of ['pointerup', 'pointercancel', 'touchend'] as const) window.addEventListener(ev, up, true);
  };
  useEffect(() => () => window.clearTimeout(calm.current), []);
  const aside = dragging ? ' aside drag' : lapse ? ' aside run' : '', d = useDrawer();

  return (
    <div className="ov-stack">
      {!live && <button className="primary ov-now" onClick={act(resetTime)}><Icon name="reset" size={16} />{tt('time.backToNow')}</button>}
      <section className={'panel glass ov-time' + aside + drawerClass(d)} aria-label={tt('time.title')}>
        <DrawerGrip d={d} />
        <div className="ov-head">
          <div>
            <div className="eyebrow num">{offset}</div>
            <div className="ov-clock"><span className="bigtime num">{fmtTime(date)}</span><span className="muted num">{fmtDateShort(date)}</span></div>
          </div>
          <button className="round ov-soft ov-close" aria-label={tt('common.close')} onClick={() => useApp.setState({ timePanel: false })}><Icon name="close" size={16} /></button>
        </div>

        <div className="chips ov-presets">
          {PRESETS.filter(k => night[k] !== null).map(k => <button key={k} className="chip plain" onClick={preset(k)}>{tt(`time.${k}`)}</button>)}
        </div>

        <label className="ov-pick" htmlFor={uid + 'pick'}>
          <span>{tt('time.pick')}</span>
          <input id={uid + 'pick'} ref={pick} className="num" type="datetime-local" min="0001-01-01T00:00" max="9999-12-31T23:59"
            value={editing ? draft : toLocalInput(now)} onFocus={() => setDraft(toLocalInput(simNow()))} onBlur={() => setDraft(null)} onChange={e => onPick(e.target.value)} />
        </label>

        {/* The dial comes last and the player buttons just above it, so that when the panel steps aside everything not in use
            folds away above them and whatever the finger is on stays exactly where it was, at the bottom of the screen. */}
        <div className="transport ov-transport drawer-keep" dir="ltr">
          <button className="ov-skip ov-soft" aria-label={tt('time.rewind')} onClick={act(rewind)}><Icon name="rw" size={20} /></button>
          <button className="play" aria-label={tt(lapse ? 'time.pause' : 'time.play')} onClick={act(playPause)}><Icon name={lapse ? 'pause' : 'play'} size={24} /></button>
          <button className="ov-skip ov-soft" aria-label={tt('time.faster')} onClick={act(faster)}><Icon name="ff" size={20} /></button>
          <div className="ov-speed num" dir={dir} aria-live="polite">
            {lapse && <>
              <Icon name={rate < 0 ? 'rw' : 'ff'} size={12} />
              <b dir="ltr">×{fmtNum(Math.abs(rate))}</b>
              <span className="muted">{tt('time.perSec', { d: fmtDuration(rate * 1000) })}</span>
            </>}
          </div>
        </div>

        {/* Like the transport buttons of any player, the time axis runs left to right in every language. */}
        <div className="ov-dial" dir="ltr">
          <label className="ov-hidden" htmlFor={uid + 'dial'}>{tt('time.title')}</label>
          <svg aria-hidden="true" viewBox="0 0 24 10" preserveAspectRatio="none"><path d={TICKS} vectorEffect="non-scaling-stroke" /></svg>
          <input id={uid + 'dial'} className="ov-scrub" type="range" min={-SPAN} max={SPAN} step={STEP} value={thumb} aria-valuetext={`${fmtTime(date)} · ${offset}`}
            onPointerDown={grab} onTouchStart={grab}
            onChange={e => { setDraft(null); jumpTo(Date.now() + Number(e.target.value) * 60000); if (!held.current) { setDragging(true); settle(1200); } }} />
          <div className="ov-ends num" aria-hidden="true">
            <span dir={dir}>{tt('time.behind', { d: fmtDuration(SPAN * 60000) })}</span>
            <span dir={dir}>{tt('common.now')}</span>
            <span dir={dir}>{tt('time.ahead', { d: fmtDuration(SPAN * 60000) })}</span>
          </div>
        </div>
      </section>
    </div>
  );
}

// --------------------------------------------------------------------------------------------------------- guide
const FOUND = 4, LOST = 8;   // degrees from the centre: inside FOUND the target counts as found, outside LOST it can be found again

export function GuideOverlay() {
  const id = useApp(s => s.guide), mode = useApp(s => s.mode), align = useApp(s => s.align);
  if (mode !== 'sensor') return null;
  return align ? <Align /> : id ? <Guide key={id} id={id} /> : null;
}

// --------------------------------------------------------------------------------------------- compass alignment
// The phone's compass is often a few degrees off. Here the user corrects it against the real sky: by dragging the map sideways
// until it matches, or by pointing the phone at something that cannot be mistaken (the Sun, the Moon, a bright planet or star)
// and tapping once. The correction is kept (store.compassTrim) until it is reset.
const ALIGN_BODIES: ObjId[] = ['moon', 'planet:venus', 'planet:jupiter', 'planet:mars', 'planet:saturn'];
// The brightest stars, brightest first: Sirius, Canopus, Arcturus, Vega, Capella, Rigel, Procyon, Betelgeuse, Altair, Aldebaran, Antares, Spica, Pollux, Fomalhaut, Deneb, Regulus.
const ALIGN_STARS: ObjId[] = [32349, 30438, 69673, 91262, 24608, 24436, 37279, 27989, 97649, 21421, 80763, 65474, 37826, 113368, 102098, 49669].map(h => `star:${h}` as ObjId);
/** What can be pointed at now: high enough to be clear of the horizon, and not so high that left and right lose their meaning. */
function alignTargets(): ObjId[] {
  const s = useApp.getState(), day = sunAltitude(new Date(simNow()), s.location.lat, s.location.lon) > -6;
  const ok = (id: ObjId) => { const i = objInfo(id); return !!i && i.alt > 8 && i.alt < 68; };
  return (day ? (['sun', 'moon'] as ObjId[]) : [...ALIGN_BODIES, ...ALIGN_STARS]).filter(ok).slice(0, 4);
}

function Align() {
  const tt = useT(), trim = useApp(s => s.compassTrim), id = useApp(s => s.guide), g = useHud(s => s.guide), plain = useObjInfo(id)?.name ?? '';
  const [targets] = useState(alignTargets), plainFirst = useObjInfo(targets[0] ?? null)?.name ?? '';
  // English says "the Sun" and "the Moon", but plain "Saturn" or "Sirius".
  const named = (o: ObjId | null | undefined, n: string) => (n && (o === 'sun' || o === 'moon') ? tt('align.the', { name: n }) : n);
  const name = named(id, plain), first = named(targets[0], plainFirst);
  const next = () => { const i = id ? targets.indexOf(id) : -1; useApp.setState({ guide: targets[(i + 1) % targets.length] }); };
  const shown = Math.abs(trim) < 0.5 ? tt('align.none') : tt(trim < 0 ? 'align.right' : 'align.left', { d: fmtNum(Math.round(Math.abs(trim))) });
  const snap = () => {
    if (!g || !id) return;
    if (Math.abs(g.dAlt) > 12) { toast(tt(g.dAlt > 0 ? 'align.raise' : 'align.lower'), 3600); return; }
    if (Math.abs(g.dAz) > 70) { toast(tt('align.far', { name }), 4200); return; }
    setTrim(useApp.getState().compassTrim + g.dAz); vibrate(60); toast(tt('align.ok'), 2600); useApp.setState({ guide: null });
  };
  return (
    <section className="panel glass ov-guide ov-align" aria-label={tt('align.title')}>
      <div className="align-top">
        <div className="align-row" dir="ltr">
          <button className="round glass" aria-label={tt('align.nudgeL')} onClick={() => setTrim(trim + 1)}><Icon name="back" size={20} /></button>
          <div className="align-val" dir="auto"><div className="eyebrow">{tt('align.title')}</div><b className="num" role="status">{shown}</b></div>
          <button className="round glass" aria-label={tt('align.nudgeR')} onClick={() => setTrim(trim - 1)}><Icon name="fwd" size={20} /></button>
        </div>
        <button className="primary" onClick={stopAlign}>{tt('align.done')}</button>
      </div>
      {id && name ? (
        // The second way, opened on request: point the phone at something bright and line the map up in one tap.
        <div className="align-step">
          <p className="muted" role="status">{tt('align.step', { name })}{id === 'sun' && <> {tt('align.sun')}</>}</p>
          <div className="align-links">
            <button className="link strong" onClick={snap}>{tt('align.go')}</button>
            {targets.length > 1 && <button className="link" onClick={next}>{tt('align.other')}</button>}
            <button className="link" onClick={() => useApp.setState({ guide: null })}>{tt('common.cancel')}</button>
          </div>
        </div>
      ) : (
        <div className="align-links">
          {first && <button className="link" onClick={() => useApp.setState({ guide: targets[0] })}>{tt('align.by', { name: first })}</button>}
          {Math.abs(trim) >= 0.5 && <button className="link" onClick={() => setTrim(0)}>{tt('align.reset')}</button>}
        </div>
      )}
    </section>
  );
}

/** Which way to move the phone. These are real-world directions, so they are never mirrored for right-to-left languages. */
function MoveIcon({ kind, flip }: { kind: 'turn' | 'tilt'; flip: boolean }) {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      style={flip ? { transform: kind === 'turn' ? 'scaleX(-1)' : 'scaleY(-1)' } : undefined}>
      {kind === 'turn' ? <><path d="M4 12a8 8 0 0 1 14-5.3" /><path d="M18.5 2.5V7H14" /></> : <><path d="M12 19V5" /><path d="M6 11l6-6 6 6" /></>}
    </svg>
  );
}

type Reading = NonNullable<Hud['guide']>;
/** The live reading toward the guide target. The one present when guiding starts may still describe the previous target,
 *  so it waits for the next: use it in a component keyed by the target. */
export function useGuideReading(): Reading | null {
  const raw = useHud(s => s.guide), stale = useRef(raw);
  return raw && raw !== stale.current ? raw : null;
}

/** The arrow that circles the centre ring and points at the target. Gone once the target is inside the ring. */
export function GuideArrow({ g, reach = FOUND }: { g: Reading | null; reach?: number }) {
  const spin = useRef(0);
  // Keep the angle continuous so the arrow glides the short way round instead of spinning back through zero.
  if (g) spin.current += Math.atan2(Math.sin(g.angle - spin.current), Math.cos(g.angle - spin.current));
  if (!g || g.sep <= reach) return null;
  const w = window.innerWidth, h = window.innerHeight, orbit = Math.min(w, h) * 0.3;
  // When the target is in view and nearer than the orbit, pull the arrow in so it never sits beyond what it points at.
  const radius = g.onScreen ? Math.min(orbit, Math.max(orbit * 0.5, Math.hypot(g.x - w / 2, g.y - h / 2) - 40)) : orbit;
  return (
    <div className="arrow ov-arrow gold" style={{ transform: `rotate(${spin.current}rad) translateX(${radius}px)` }}>
      <svg aria-hidden="true" width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 9l13 13L8 35" opacity="0.45" /><path d="M21 9l13 13-13 13" />
      </svg>
    </div>
  );
}

/** How far to turn and tilt, and a bar that fills as the target gets nearer. */
export function GuideSteps({ g, found }: { g: Reading | null; found: boolean }) {
  const tt = useT(), left = !!g && g.dAz < 0, down = !!g && g.dAlt < 0, deg = (v: number) => `${fmtNum(Math.round(Math.abs(v)))}°`;
  return (
    <>
      <div className="tiles ov-two">
        <div className="tile ov-dir"><MoveIcon kind="turn" flip={left} /><div><b className="num">{g ? deg(g.dAz) : '–'}</b><span>{tt(left ? 'guide.left' : 'guide.right')}</span></div></div>
        <div className="tile ov-dir"><MoveIcon kind="tilt" flip={down} /><div><b className="num">{g ? deg(g.dAlt) : '–'}</b><span>{tt(down ? 'guide.down' : 'guide.up')}</span></div></div>
      </div>
      <div className="ov-bar" aria-hidden="true"><div style={{ width: `${g ? Math.max(3, Math.min(100, found ? 100 : 100 - g.sep / 1.8)) : 3}%` }} /></div>
    </>
  );
}

function Guide({ id }: { id: ObjId }) {
  useEffect(()=>recordStep('guidance_started'),[id]);
  const tt = useT(), g = useGuideReading(), name = useObjInfo(id)?.name ?? '', near = useRef(false);
  useEffect(() => {
    if (!g) return;
    if (g.sep < FOUND) { if (!near.current) { near.current = true; vibrate(60); } }
    else if (g.sep > LOST) near.current = false;
  }, [g]);
  const found = !!g && g.sep < FOUND;
  return (
    <>
      <GuideArrow g={g} />
      <section className="panel glass ov-guide" aria-label={`${tt('guide.to')} ${name}`}>
        <div className="ov-head mid">
          <div><div className="eyebrow">{tt('guide.to')}</div><h2 className="ov-name">{name}</h2></div>
          <span className="ov-acts">
            {!isSmallBody(id) && <button className="round glass" aria-label={tt('obj.details')} onClick={() => push({ name: 'object', id })}><Icon name="info" size={20} /></button>}
            <button className="secondary" onClick={stopGuide}>{tt('guide.stop')}</button>
          </span>
        </div>
        <GuideSteps g={g} found={found} />
        {found && g.alt > 0 && id !== 'sun' && <Sighting key={id} aligned/>}
        <p className="ov-note muted" role="status">
          {found && <Icon name="check" size={14} />}
          {found ? tt('guide.found') : g && g.alt < 0 ? tt('guide.below', { name }) : tt('guide.follow')}
        </p>
      </section>
    </>
  );
}

// ------------------------------------------------------------------------------------------------------------ AR
/** The camera picture behind the sky, and the slider that blends between the two. */
export function ARLayer() {
  const tt = useT(), ar = useApp(s => s.ar), mix = useApp(s => s.arMix);
  const busy = useApp(s => !!s.selected || s.timePanel || !!s.guide || s.stack.length > 0);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!ar) return;
    const el = video.current;
    let stream: MediaStream | null = null, done = false;
    const giveUp = () => { if (done) return; toast(t('ar.unavailable')); useApp.setState({ ar: false }); };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera access');
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (done) { s.getTracks().forEach(tr => tr.stop()); return; }
        stream = s;
        s.getVideoTracks().forEach(tr => tr.addEventListener('ended', giveUp));   // camera taken away or permission withdrawn
        if (el) { el.srcObject = s; el.play()?.catch(() => { /* the autoplay attribute starts it as soon as it may */ }); }
      } catch { giveUp(); }
    })();
    return () => { done = true; stream?.getTracks().forEach(tr => tr.stop()); if (el) el.srcObject = null; };
  }, [ar]);

  if (!ar) return null;
  return (
    <>
      <video ref={video} className="ar-video" playsInline muted autoPlay aria-hidden="true" />
      {!busy && (
        <div className="ar-strip glass">
          <span aria-hidden="true">{tt('ar.camera')}</span>
          <input type="range" min={0} max={100} step={1} value={Math.round(mix * 100)} aria-label={`${tt('ar.camera')} – ${tt('ar.map')}`}
            onChange={e => useApp.setState({ arMix: Number(e.target.value) / 100 })} />
          <span aria-hidden="true">{tt('ar.map')}</span>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------------------------------------------- paywall
/** On the website nothing is sold: this replaces the buy buttons with a way to the app. */
export function AppOnly() {
  const tt = useT();
  return (<>
    <p className="soft">{tt('pay.appOnly')}</p>
    <a className="primary" href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">{tt('pay.getApp')}</a>
    <div className="actions"><button className="secondary" onClick={closePaywall}>{tt('pay.notNow')}</button></div>
  </>);
}
export function Paywall() {
  const feature = useEntitlements(s => s.paywallFor);
  return feature ? <PaywallCard key={feature} feature={feature} /> : null;
}

const PAY_POINTS: StringKey[] = ['pay.get1', 'pay.get2', 'pay.get3', 'pay.get4', 'pay.get5', 'pay.get6'];
function PaywallCard({ feature }: { feature: PaywallReason }) {
  const tt = useT(), uid = useId(), card = useRef<HTMLDivElement>(null), open = useRef(true);
  const [prices, setPrices] = useState<Record<string, string>>({}), [trials, setTrials] = useState<Record<string, number>>({}), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  useEffect(() => {
    open.current = true;
    purchases().prices().then(p => { if (open.current) setPrices(p); }).catch(() => { /* the store is unreachable: show the buttons without prices */ });
    purchases().trialDays?.().then(d => { if (open.current) setTrials(d); }).catch(() => { /* no trial line */ });
    card.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closePaywall(); };
    window.addEventListener('keydown', onKey);
    return () => { open.current = false; window.removeEventListener('keydown', onKey); };
  }, []);

  const tier = tierFor(feature), products = PRODUCTS.filter(p => p.tier === tier);
  const body = feature === 'plus' ? tt('pay.bodyPlus') : tt('pay.body', { feature: tt(`feature.${feature}`) });
  // A purchase can finish after this card was dismissed; `open` keeps a late answer from closing a newer paywall.
  const buy = async (id: string) => {
    setBusy(true); setNote('');
    try { await purchases().purchase(id); await refreshTier(); if (useEntitlements.getState().tier === 'plus') recordStep('subscription_started'); if (open.current) closePaywall(); }
    catch { if (open.current) setBusy(false); }   // cancelled or declined: the store has already said why, so stay here
  };
  const restore = async () => {
    setBusy(true); setNote('');
    try { await purchases().restore(); await refreshTier(); if (!open.current) return; if (useEntitlements.getState().tier === tier) { closePaywall(); return; } setNote(tt('pay.restoreNone')); }
    catch { /* the store could not be reached: nothing changed */ }
    if (open.current) setBusy(false);
  };

  return (
    <div className="modal" onClick={e => { if (e.target === e.currentTarget) closePaywall(); }}>
      <div className="ov-pay" ref={card} role="dialog" aria-modal="true" aria-labelledby={uid} aria-busy={busy} tabIndex={-1}>
        <h2 id={uid} className="display">{tt('pay.title')}</h2>
        <p className="soft">{body}</p>
        {feature!=='plus' && <small className="muted">{tt('pay.naming')}</small>}
        <ul className="pay-list">{PAY_POINTS.map(k => <li key={k}><Icon name="check" size={15} />{tt(k)}</li>)}</ul>
        {purchases().appOnly ? <AppOnly /> : <>
        {products.map(p => (
          <button key={p.id} className={p.period === 'year' ? 'primary' : 'primary alt'} disabled={busy} onClick={() => void buy(p.id)}>
            <span>{tt(`pay.plan.${p.period}`)}</span>
            <small>{trials[p.id] && p.period === 'year' ? tt('pay.price.yearTrial', { days: trials[p.id], price: priceLabel(prices, p.id, p.price) }) : tt(`pay.price.${p.period}`, { price: priceLabel(prices, p.id, p.price) })}</small>
          </button>
        ))}
        <div className="actions">
          <button className="secondary" disabled={busy} onClick={() => void restore()}>{tt('pay.restore')}</button>
          <button className="secondary" onClick={closePaywall}>{tt('pay.notNow')}</button>
        </div>
        </>}
        <p className="ov-note muted" role="status">{note}</p>
        {!purchases().appOnly && <p className="credit pay-legal">{products.some(p => p.period !== 'once') && <>{tt('pay.renew')}<br /></>}<LegalAgree /></p>}
      </div>
    </div>
  );
}
