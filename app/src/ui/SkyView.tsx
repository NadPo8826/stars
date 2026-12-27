// The live sky: mounts the renderer, turns touches into look/zoom/tap, and draws the chrome around it.
import { useEffect, useRef, useState } from 'react';
import { SkyRenderer } from '../sky/SkyRenderer';
import { goSky, isLive, open3d, openFlight, openTab, push, resetTime, select, setTrim, simNow, stopGuide, toast, useApp } from '../core/store';
import { has3d } from '../core/model3d';
import { compassShort, fmtDateShort, fmtTime, isRtl, langDef, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { assetUrl } from '../core/catalog';
import { satellitesNow } from '../core/satellites';
import { headingIsAbsolute, nativeMotion, startSensors, stopSensors } from '../core/sensors';
import { can, withFeature } from '../core/entitlements';
import { useTour } from './Tour';
import type { ObjId } from '../core/types';
import { satLabel, showInSky, skyPause, skyRef, useHud, useTick } from './common';
import { Icon } from './icons';

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** Time of the last user interaction or state change, used to decide when the renderer may slow down. */
const activity = { t: 0 };

export function SkyView() {
  const wrap = useRef<HTMLDivElement>(null), glRef = useRef<HTMLCanvasElement>(null), lblRef = useRef<HTMLCanvasElement>(null);
  const catalog = useApp(s => s.catalog)!, lang = useApp(s => s.lang);

  useEffect(() => {
    const r = new SkyRenderer(glRef.current!, lblRef.current!, catalog); skyRef.current = r;
    // The faint stars are only seen when zoomed in, so they load after the sky is already on screen.
    void fetch(assetUrl('data/stars-deep.bin')).then(x => (x.ok ? x.arrayBuffer() : null)).then(b => { if (b && skyRef.current === r) r.addDeepStars(b); }).catch(() => { /* the sky works without them */ });
    r.onHud = h => useHud.setState(h); r.onBodies = b => useApp.setState({ bodies: b });
    const el = wrap.current!, fit = () => r.resize(el.clientWidth || 1, el.clientHeight || 1);
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    let namedFrom: unknown = null, publicFrom: unknown = null;
    const apply = (s = useApp.getState()) => { activity.t = performance.now(); r.layers = s.layers; r.land = s.land; r.selected = s.selected; r.guide = s.guide; r.yawOffset = s.compassTrim; r.ar = s.ar; r.arMix = s.arMix; r.mode = s.mode; if (s.ar) r.fov = 62;
      if (namedFrom !== s.gifts || publicFrom !== s.publicNames) { namedFrom = s.gifts; publicFrom = s.publicNames; r.named = s.gifts.map(g => ({ id: g.obj, name: g.name }));
        const own = new Set(s.gifts.map(g => g.obj)); r.publicNamed = Object.values(s.publicNames).filter(p => !own.has(p.obj)).map(p => ({ id: p.obj, name: p.name })); } };
    apply(); const unsub = useApp.subscribe(apply);
    let raf = 0, last = performance.now();
    // Full frame rate while something moves; a third of it when the sky is just sitting there (saves battery).
    let skip = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (skyPause.on) { last = now; return; }
      const s = useApp.getState(), busy = now - activity.t < 2500 || s.mode === 'sensor' || s.clock.rate !== 1 || r.isAnimating();
      if (!busy && (skip = (skip + 1) % 3) !== 0) return;
      const dt = Math.min(100, now - last); last = now;
      r.setTime(simNow(), s.location.lat, s.location.lon); r.frame(dt);
    };
    raf = requestAnimationFrame(loop);
    const sat = window.setInterval(() => {
      const s = useApp.getState();
      r.setSatellites(s.layers.satellites ? satellitesNow(new Date(simNow()), s.location.lat, s.location.lon, (id, raw) => id === 'sat:25544' || id === s.selected ? satLabel(id, raw) : '') : []);
    }, 1000);
    return () => { cancelAnimationFrame(raf); window.clearInterval(sat); unsub(); ro.disconnect(); r.dispose(); skyRef.current = null; };
  }, [catalog]);

  useEffect(() => { const d = langDef(lang); skyRef.current?.setLanguage(lang, d.display, d.body, d.dir === 'rtl', DIRS.map(k => t(`dir.${k}` as StringKey))); }, [lang, catalog]);

  // ---- touch: one finger looks around, two fingers zoom, a quick tap selects
  const ptrs = useRef(new Map<number, { x: number; y: number }>()), gesture = useRef({ moved: 0, t0: 0, pinch: 0, mid: 0, vx: 0, vy: 0, lt: 0, over: 1, wt: 0 });
  /** Zooming in past the closest zoom, with something selected that has a close-up, opens it: the object grows out of its place in the sky. */
  const pushIn = (factor: number) => {
    const g = gesture.current, r = skyRef.current, s = useApp.getState(); if (!r) return;
    if (factor <= 1 || !r.atClosest() || s.ar || s.view3d || useTour.getState().on || !has3d(s.selected)) { if (factor < 1) g.over = 1; return; }
    g.over *= factor; if (g.over < 1.3) return;
    const p = r.screenOf(s.selected); g.over = 1; if (!p) return;
    ptrs.current.clear(); g.pinch = 0; open3d(s.selected, { ...p, r: 3 });
  };
  const onDown = (e: React.PointerEvent) => {
    // A new first finger starts a new gesture: drop any finger whose lift was never reported (else a one-finger drag reads as a pinch and only zooms).
    if (e.isPrimary) ptrs.current.clear();
    activity.t = performance.now(); (e.target as Element).setPointerCapture?.(e.pointerId); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current; if (ptrs.current.size === 1) { g.moved = 0; g.t0 = performance.now(); g.vx = g.vy = 0; g.lt = g.t0; } g.pinch = 0; g.over = 1;
    skyRef.current?.fling(0, 0);
  };
  const onMove = (e: React.PointerEvent) => {
    const p = ptrs.current.get(e.pointerId), r = skyRef.current; if (!p || !r || useApp.getState().view3d) return; activity.t = performance.now();
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; const g = gesture.current;
    if (ptrs.current.size === 1) {
      g.moved += Math.abs(dx) + Math.abs(dy); if (g.moved < 6) return;
      const s = useApp.getState();
      // Following the phone, a sideways drag corrects the compass instead, where there is something to correct against: in the alignment mode, with the camera on,
      // or on a phone whose compass gives no north. The sky follows the finger.
      const trims = s.mode === 'sensor' && (s.align || s.ar || (!headingIsAbsolute && (!!s.guide || useTour.getState().on)));
      if (trims) { setTrim(s.compassTrim - dx * r.degPerPx()); return; }
      // Otherwise a real drag with one finger means "let me steer": hand over to dragging, from where the view is now. Not while being guided.
      if (s.mode === 'sensor' && !s.guide && !useTour.getState().on) {
        if (g.moved < 18 || g.t0 < useTour.getState().endedAt) return;   // a finger already down when the tour ended is not a choice
        stopSensors(); useApp.setState({ mode: 'touch' }); tipOnce('sky.manualOn', 3600);
      } else if (s.mode === 'sensor') return;
      r.drag(dx, dy); const now = performance.now(), dt = Math.max(1, now - g.lt); g.lt = now; g.vx = g.vx * 0.6 + (dx / dt) * 0.4; g.vy = g.vy * 0.6 + (dy / dt) * 0.4;
    } else if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      // Two fingers pushed sideways together also correct the compass, in the same cases. A pinch must never do it: it used to nudge the sky a little sideways with every zoom.
      const s = useApp.getState(), mid = (a.x + b.x) / 2, slide = g.pinch ? mid - g.mid : 0; g.mid = mid;
      if (s.mode === 'sensor' && (s.align || s.ar || !headingIsAbsolute) && Math.abs(slide) > 1.5 * Math.abs(d - g.pinch)) setTrim(s.compassTrim - slide * r.degPerPx());
      if (g.pinch) { r.zoomToward(d / g.pinch, useApp.getState().selected); pushIn(d / g.pinch); } g.pinch = d; g.moved = 99;
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const g = gesture.current, r = skyRef.current, was = ptrs.current.size; ptrs.current.delete(e.pointerId); g.pinch = 0; if (!r || was !== 1) return;
    if (g.moved < 6 && performance.now() - g.t0 < 450) {
      const box = wrap.current!.getBoundingClientRect(), id = r.pick(e.clientX - box.left, e.clientY - box.top);
      if (useTour.getState().on || useApp.getState().align) return;   // the tour decides what is selected, and while aligning a tap picks nothing
      select(id); r.focusTap(id);
      if (useApp.getState().guide && id !== useApp.getState().guide) stopGuide();
    } else if (performance.now() - g.lt < 60) r.fling(g.vx, g.vy);
  };
  const onWheel = (e: React.WheelEvent) => {
    const g = gesture.current, f = Math.exp(-e.deltaY * 0.0015); const now = performance.now(); if (now - g.wt > 600) g.over = 1; activity.t = g.wt = now;
    skyRef.current?.zoomToward(f, useApp.getState().selected); pushIn(Math.pow(f, 0.5));
  };

  return (
    <div className="sky" ref={wrap}>
      <canvas className="gl" ref={glRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={e => { ptrs.current.delete(e.pointerId); gesture.current.pinch = 0; }} onWheel={onWheel} />
      <canvas className="labels" ref={lblRef} />
    </div>
  );
}

/** Switches between dragging and pointing the phone. Must run from a tap so iOS can show its permission prompt. */
export async function toggleSensors() {
  const s = useApp.getState();
  if (s.mode === 'sensor') { stopSensors(); useApp.setState({ mode: 'touch', ar: false, guide: null, align: false }); tipOnce('sky.manualOn', 3600); return; }
  const status = await startSensors(q => skyRef.current?.setSensorQuaternion(q));
  if (status === 'granted') { useApp.setState({ mode: 'sensor', sensor: 'granted' }); if (!useApp.getState().stack.length) tipOnce(headingIsAbsolute ? 'sky.sensorOn' : 'sky.calibrate', 4200); }
  else { useApp.setState({ sensor: status, mode: 'touch' }); toast(t('sky.sensorDenied'), 4200); }
}

/** "Guide me there" on the object card: guiding means pointing the phone, so in drag mode it first switches to following the
 *  phone (from this tap, so iPhone can ask) and then shows the guiding arrow. Where the phone has no motion sensors, or
 *  access was refused, it glides the map to the object instead, without asking again. */
export async function guideByPhone(id: ObjId) {
  const s = useApp.getState();
  if (s.mode !== 'sensor' && s.sensor !== 'denied' && s.sensor !== 'unavailable') await toggleSensors();
  showInSky(id);
}

/** A how-to for a mode, shown only the first time the user turns that mode on. */
function tipOnce(key: 'sky.manualOn' | 'sky.sensorOn' | 'sky.calibrate', ms: number) {
  const k = 'starloom.tip.' + key;
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { /* private mode: show it */ }
  toast(t(key), ms);
}

/** Every opening starts by following the phone, whichever mode the user left it in last time: pointing the phone is
 *  what the app is for, and drag mode is a choice for the moment. It starts at once where no permission is needed, and
 *  on iPhone (which asks only after a touch) at the first touch of the screen. */
export async function resumeLookingAround() {
  try { localStorage.removeItem('starloom.mode'); } catch { /* the last mode is no longer kept */ }
  if (typeof DeviceOrientationEvent === 'undefined' && !nativeMotion()) return;
  // Inside the iPhone app the motion sensors are read natively and need no tap; in Safari a page must ask from a tap.
  const askFirst = !nativeMotion() && typeof (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function';
  if (!askFirst) {
    const status = await startSensors(q => skyRef.current?.setSensorQuaternion(q));
    if (status === 'granted') useApp.setState({ mode: 'sensor', sensor: 'granted' });
    return;
  }
  // Only a tap on the sky itself turns it on: a tap on a button or a tab means something else, and a drag means dragging.
  const once = (e: Event) => {
    if (!(e.target instanceof Element) || !e.target.closest('.sky') || useApp.getState().stack.length) return;
    window.removeEventListener('click', once, true);
    if (useApp.getState().mode !== 'sensor') void toggleSensors();
  };
  window.addEventListener('click', once, true);
  // Choosing drag mode, or opening another screen first, drops the offer.
  const unsub = useApp.subscribe((st, prev) => { if (st.stack.length && !prev.stack.length) { window.removeEventListener('click', once, true); unsub(); } });
  toast(t('sky.touchToPoint'), 5000);
}

/** Opens the compass alignment on the sky. Must run from a tap, because it may first have to switch on following the phone. */
export async function startAlign() {
  if (useApp.getState().mode !== 'sensor') await toggleSensors();
  if (useApp.getState().mode !== 'sensor') return;   // no motion sensors, or access refused: the message was already shown
  useApp.setState({ align: true, guide: null, selected: null, timePanel: false, stack: [] });
  toast(t('align.drag'), 6000);
}

/** How the sky is steered (drag, phone direction, camera): one small button at the side that opens for a few seconds. */
function ModeBar() {
  const tt = useT(), mode = useApp(s => s.mode), ar = useApp(s => s.ar);
  const [open, setOpen] = useState(false), timer = useRef(0), box = useRef<HTMLDivElement>(null);
  const arm = (ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), ms); };
  useEffect(() => () => clearTimeout(timer.current), []);
  // A touch anywhere else (the sky, the dock) folds it away at once.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', away, true); return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  const HOLD = 3000, AFTER_PRESS = 1800, off = open ? 0 : -1;
  // Both states stay in the page, so the button can grow into the panel and shrink back instead of popping.
  return (
    <div className={'modebar' + (open ? ' open' : '')} ref={box}>
      <button className={'round glass modebtn' + (mode === 'sensor' ? ' on' : '')} aria-label={tt('sky.mode')} aria-expanded={open} tabIndex={open ? -1 : 0} onClick={() => { setOpen(true); arm(HOLD); }}>
        <Icon name={ar ? 'camera' : mode === 'sensor' ? 'compass' : 'hand'} size={18} />
      </button>
      <div className="modepanel" aria-hidden={!open}>
        {mode === 'sensor' && <button className={'chip glass' + (ar ? ' on' : '')} aria-pressed={ar} aria-label={tt('nav.ar')} tabIndex={off} onClick={() => { arm(AFTER_PRESS); withFeature('ar', () => useApp.setState({ ar: !ar })); }}><Icon name="camera" size={16} /><span className="lbl">{tt('nav.ar')}</span></button>}
        <div className="seg glass" role="group" aria-label={tt('sky.mode')}>
          <button className={mode === 'sensor' ? 'on' : ''} aria-pressed={mode === 'sensor'} tabIndex={off} onClick={() => { arm(AFTER_PRESS); if (mode !== 'sensor') void toggleSensors(); }}><Icon name="compass" size={16} />{tt('sky.point')}</button>
          <button className={mode === 'touch' ? 'on' : ''} aria-pressed={mode === 'touch'} tabIndex={off} onClick={() => { arm(AFTER_PRESS); if (mode === 'sensor') void toggleSensors(); }}><Icon name="hand" size={16} />{tt('sky.drag')}</button>
        </div>
      </div>
    </div>
  );
}

/** Top bar, heading read-out and dock shown over the sky. */
export function Chrome() {
  const tt = useT(); useTick(1000);
  const s = useApp(), hud = useHud(), top = s.stack[s.stack.length - 1], tab = top && (top.name === 'find' || top.name === 'tonight' || top.name === 'learn' || top.name === 'saved') ? top.name : null;
  const onSky = s.stack.length === 0, live = isLive(), now = new Date(simNow());
  const locName = s.location.source === 'default' ? tt('loc.choose') : s.location.source === 'gps' ? tt('loc.current') : s.location.name;
  const touring = useTour(x => x.on) && onSky;
  if (s.flight) return null;   // the flight fades in over the sky itself at lift-off and back to it on landing: no buttons over it then
  const showDock = (onSky || !!tab) && !s.timePanel && !((s.guide || s.align) && s.mode === 'sensor') && !touring;
  return (
    <>
      {onSky && !touring && <>
        <div className="fade-top" /><div className="fade-bottom" />
        <div className="topbar">
          <div className="row-gap" style={{ minWidth: 0 }}>
            <button className="chip glass" onClick={() => push({ name: 'location' })} style={{ minWidth: 0 }}>
              <span className="gold" style={{ display: 'inline-flex' }}><Icon name="pin" size={16} /></span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{locName}</span>
            </button>
            <button className={'chip glass num' + (live ? '' : ' on')} aria-label={tt('time.title')} onClick={() => (!live && !can('timeTravel') ? resetTime() : withFeature('timeTravel', () => useApp.setState({ timePanel: !s.timePanel, selected: null })))}>
              <Icon name="clock" size={16} />{fmtTime(now)}
            </button>
          </div>
          <div className="row-gap">
            <button className="round glass flybtn" aria-label={tt('fly.open')} onClick={() => openFlight(null)}><Icon name="rocket" size={19} /></button>
            <div className="row-gap eyegear"><button className={'round glass' + (s.night ? ' on' : '')} aria-label={tt('settings.night')} aria-pressed={s.night} onClick={() => withFeature('nightVision', () => useApp.setState({ night: !s.night }))}><Icon name="eye" size={18} /></button>
            <button className="round glass" aria-label={tt('settings.title')} onClick={() => push({ name: 'settings' })}><Icon name="gear" size={19} /></button></div>
          </div>
        </div>
        <div className="heading">
          <b className="num">{compassShort(hud.az)} {Math.round(hud.az)}°</b>
          <span className="num">{hud.alt >= 0 ? tt('sky.up', { alt: Math.round(hud.alt) }) : tt('sky.below')}{live ? '' : ' · ' + fmtDateShort(now)}</span>
        </div>
      </>}
      {showDock && (
        <nav className="dock glass">
          <button className={tab === 'find' ? 'on' : ''} onClick={() => openTab('find')}><Icon name="find" size={22} />{tt('nav.find')}</button>
          <button className={tab === 'tonight' ? 'on' : ''} onClick={() => openTab('tonight')}><Icon name="moon" size={22} />{tt('nav.tonight')}</button>
          <button className={'main' + (onSky ? ' here' : '')} aria-label={tt('nav.sky')} aria-current={onSky ? 'page' : undefined} onClick={goSky}><Icon name="sky" size={28} /></button>
          <button className={tab === 'learn' ? 'on' : ''} onClick={() => openTab('learn')}><Icon name="book" size={22} />{tt('nav.learn')}</button>
          <button className={tab === 'saved' ? 'on' : ''} onClick={() => openTab('saved')}><Icon name="heart" size={22} />{tt('nav.saved')}</button>
        </nav>
      )}
      {onSky && !s.guide && !s.align && !s.selected && !s.timePanel && <ModeBar />}
    </>
  );
}
export const rtlFlip = () => isRtl();
