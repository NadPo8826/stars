// The flight to the stars: a full-screen ship's view. Look around by pointing the phone or by dragging, tap a star and
// fly there on autopilot, or pick a speed and fly wherever you look. Everything shown is worked out from real data:
// see core/space.ts and sky/FlightRenderer.ts.
import { useEffect, useRef, useState } from 'react';
import * as A from 'astronomy-engine';
import { FlightRenderer, LANDED, type Body, type FlightHud } from '../sky/FlightRenderer';
import { allStarFacts } from '../core/content';
import { getObj, nameOf } from '../core/catalog';
import { skyMatrix } from '../core/astro';
import { PLANETS } from '../data/planets';
import { closeFlight, simNow, toast, useApp } from '../core/store';
import { fmtDuration, fmtNum, fmtSmart, langDef, loc, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import {
  apparentMag, AU_PER_PC, constellationOf, extraName, idOf, indexOf, LIGHT_S_PER_PC, loadSpace, LY_PER_PC, SPEEDS, type Space, type StarPhysics, type V3,
  flightName, pairOf,
} from '../core/space';
import { starType } from '../core/model3d';
import { vibrate } from '../core/sensors';
import { Fit, skyPause, skyRef, useHud } from './common';
import { Icon } from './icons';
import { toggleSensors } from './SkyView';

/** "4.37 light-years", or astronomical units when it is closer than a few light-weeks. */
export function fmtDist(pc: number): string {
  const ly = pc * LY_PER_PC;
  if (ly >= 0.05) return t('u.ly', { n: fmtSmart(ly) });
  const au = pc * AU_PER_PC;
  return t('u.au', { n: au < 10 ? fmtNum(au, 2) : fmtNum(au, au < 100 ? 1 : 0) });
}
const compact = (n: number) => new Intl.NumberFormat(loc(), { notation: 'compact', maximumFractionDigits: n < 1e4 ? 0 : 1 }).format(n);
export function fmtSpeed(c: number): string {
  if (c < 0.001) return t('u.kms', { n: fmtNum(c * 299792.458, c * 299792.458 < 10 ? 1 : 0) });
  if (c < 0.995) return t('fly.pctC', { n: fmtNum(c * 100, c < 0.1 ? 1 : 0) });
  return t('fly.xc', { n: c < 1000 ? fmtSmart(c) : compact(c) });
}
/** How long light takes to cover a distance (parsecs). */
const lightTime = (pc: number) => {
  const s = pc * LIGHT_S_PER_PC, y = s / 31557600;
  return s < 60 ? t('u.lightSec', { n: fmtNum(s, 1) }) : y >= 10 ? t('u.years', { n: fmtNum(Math.round(y)) }) : y >= 2 ? t('u.years', { n: fmtNum(y, 1) }) : fmtDuration(s * 1000);
};
/** The planets and the Moon where they are at a moment, in parsecs from the Sun (J2000 equatorial), Earth first. */
const BODY_LOOK: [string, A.Body, [number, number, number], number, Partial<Body>][] = [
  ['earth', A.Body.Earth, [0.45, 0.62, 0.95], 0.434, { tex: 'earth.jpg', night: 'earth-night.jpg', air: '#6fa8ff' }], ['moon', A.Body.Moon, [0.78, 0.77, 0.74], 0.12, { tex: 'moon.jpg' }],
  ['planet:mercury', A.Body.Mercury, [0.72, 0.69, 0.66], 0.142, { tex: 'mercury.jpg' }], ['planet:venus', A.Body.Venus, [0.98, 0.92, 0.76], 0.689, { tex: 'venus.jpg', air: '#ffe2b0' }],
  ['planet:mars', A.Body.Mars, [0.93, 0.52, 0.33], 0.17, { tex: 'mars.jpg', air: '#ffb48a' }], ['planet:jupiter', A.Body.Jupiter, [0.90, 0.80, 0.66], 0.538, { tex: 'jupiter.jpg', air: '#ffd9a8' }],
  ['planet:saturn', A.Body.Saturn, [0.93, 0.84, 0.6], 0.499, { tex: 'saturn.jpg', air: '#ffe6b8', ring: true }], ['planet:uranus', A.Body.Uranus, [0.67, 0.89, 0.92], 0.488, { tex: 'uranus.jpg', air: '#b6f0f2' }],
  ['planet:neptune', A.Body.Neptune, [0.45, 0.6, 0.98], 0.442, { tex: 'neptune.jpg', air: '#8fb4ff' }],
];
/** How a body is turned at a moment (IAU rotation model via astronomy-engine): longitude 0, the north pole, and longitude 90° W,
 *  as J2000 vectors, column by column. */
function orientOf(body: A.Body, tm: A.AstroTime): number[] {
  const ax = A.RotationAxis(body, tm), n: V3 = [ax.north.x, ax.north.y, ax.north.z], W = ax.spin * Math.PI / 180;
  const cr = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const q0 = cr([0, 0, 1], n), ql = Math.hypot(...q0) || 1, Q: V3 = [q0[0] / ql, q0[1] / ql, q0[2] / ql], nQ = cr(n, Q);
  const p: V3 = [Q[0] * Math.cos(W) + nQ[0] * Math.sin(W), Q[1] * Math.cos(W) + nQ[1] * Math.sin(W), Q[2] * Math.cos(W) + nQ[2] * Math.sin(W)];
  return [...p, ...n, ...cr(p, n)];
}
const EARTH_KM = 12742;
function solarSystem(date: Date, names: (id: string) => string): Body[] {
  const tm = A.MakeTime(date), e = A.HelioVector(A.Body.Earth, tm), m = A.GeoVector(A.Body.Moon, tm, false);
  return BODY_LOOK.map(([id, body, rgb, albedo, look]) => {
    const v = id !== 'moon' ? A.HelioVector(body, tm) : { x: e.x + m.x, y: e.y + m.y, z: e.z + m.z };
    const km = id === 'earth' ? EARTH_KM : PLANETS[id].body.diameterKm;
    return { id, name: names(id), pos: [v.x / AU_PER_PC, v.y / AU_PER_PC, v.z / AU_PER_PC] as V3, rPc: km / 2 / 1.495978707e8 / AU_PER_PC, rgb, albedo, tex: look.tex!, ...look, orient: orientOf(body, tm) };
  });
}
/** The speed slider runs on a log scale from the probe speed to a billion c: 0…1000 steps. */
const LO = Math.log(SPEEDS[0]), HI = Math.log(SPEEDS[SPEEDS.length - 1]);
const toSlider = (c: number) => Math.round((Math.log(c) - LO) / (HI - LO) * 1000);
const fromSlider = (v: number) => { const c = Math.exp(LO + v / 1000 * (HI - LO)); for (const p of SPEEDS) if (Math.abs(Math.log(c / p)) < 0.12) return p; const e = Math.pow(10, Math.floor(Math.log10(c)) - 1); return Math.round(c / e) * e; };   // snaps to the chips and to round numbers

const speedLabel = (c: number) => c < 0.001 ? '' : c === 1 ? 'c' : c === 1e3 ? '1,000c' : c === 1e6 ? '1M c' : '1B c';

export function FlightView() {
  const f = useApp(s => s.flight);
  return f ? <Flight target={f.target} /> : null;
}

function Flight({ target }: { target: string | null }) {
  const bodyName = (id: string) => id === 'earth' ? t('fly.earth') : nameOf(getObj(useApp.getState().catalog!, id), useApp.getState().lang);
  const tt = useT(), lang = useApp(s => s.lang), mode = useApp(s => s.mode), catalog = useApp(s => s.catalog)!;
  const glRef = useRef<HTMLCanvasElement>(null), lblRef = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  const fr = useRef<FlightRenderer | null>(null), spRef = useRef<Space | null>(null);
  const [hud, setHud] = useState<FlightHud | null>(null), [picked, setPicked] = useState<number | null>(null), [cruise, setCruise] = useState(0), [slid, setSlid] = useState(1);
  const [landing, setLanding] = useState(false), [arrival, setArrival] = useState<{ i: number; ph: StarPhysics; facts: boolean } | null>(null), [on, setOn] = useState(false), [hint, setHint] = useState(true);

  useEffect(() => {
    let live = true, raf = 0, ro: ResizeObserver | null = null;
    skyPause.on = true;
    const frame = requestAnimationFrame(() => setOn(true));
    void Promise.all([loadSpace(), allStarFacts()]).then(([sp, facts]) => {
      if (!live || !glRef.current || !lblRef.current) return;
      spRef.current = sp;
      const s = useApp.getState(), now = new Date(simNow()), h = useHud.getState();
      // The ship starts 2 km above the user's place, looking where the sky view looked, and lifts off from there.
      const sky = skyMatrix(now, s.location.lat, s.location.lon), bodies = solarSystem(now, bodyName);
      let r: FlightRenderer;
      try { r = new FlightRenderer(glRef.current, lblRef.current, sp, catalog, { sky, bodies, az: h.az, alt: h.alt, fov: h.fov }); }
      catch { toast(t('fly.failed')); closeFlight(); return; }
      fr.current = r;
      for (const [id, fx] of Object.entries(facts)) { const i = indexOf(sp, id); if (i !== null) r.facts.set(i, fx); }
      r.labels = { sun: nameOf(getObj(catalog, 'sun'), s.lang), earth: t('fly.earth') }; r.fmtDist = fmtDist;
      const d = langDef(s.lang); r.setLanguage(s.lang, d.body, d.dir === 'rtl');
      r.mode = s.mode; r.yawOffset = s.compassTrim;
      if (skyRef.current) skyRef.current.onSensor = q => r.setSensorQuaternion(q);
      r.onHud = setHud;
      r.onArrive = i => {
        vibrate(30);
        if (i === LANDED) { setLanding(true); window.setTimeout(closeFlight, 900); return; }
        if (i < 0) { setArrival({ i, ph: { tempK: 0, lumSun: 0, radiusSun: 0, measured: true }, facts: true }); return; }
        const ph = r.physics(i); setArrival({ i, ph, facts: !!r.facts.get(i)?.radiusSun });
      };
      const fit = () => { const el = box.current; if (el) r.resize(el.clientWidth || 1, el.clientHeight || 1); };
      ro = new ResizeObserver(fit); ro.observe(box.current!); fit();
      if (target) {
        const b = BODY_LOOK.findIndex(x => x[0] === target), i = b >= 0 ? -b - 1 : indexOf(sp, target);
        if (i !== null) { setHint(false); vibrate(15); r.launch(() => r.flyTo(i)); } else { toast(t('fly.tooFar'), 4200); r.launch(); }
      } else r.launch();
      let last = performance.now();
      const loop = (now: number) => { raf = requestAnimationFrame(loop); const dt = Math.min(100, now - last); last = now; r.frame(dt); };
      raf = requestAnimationFrame(loop);
    }).catch(() => { if (live) { toast(t('fly.failed')); closeFlight(); } });
    const unsub = useApp.subscribe(s => { const r = fr.current; if (r) { r.mode = s.mode; r.yawOffset = s.compassTrim; } });
    return () => {
      live = false; cancelAnimationFrame(frame); cancelAnimationFrame(raf); ro?.disconnect(); unsub(); skyPause.on = false;
      if (skyRef.current) skyRef.current.onSensor = null;
      fr.current?.dispose(); fr.current = null;
    };
  }, []);
  useEffect(() => { const r = fr.current; if (!r) return; const d = langDef(lang); r.setLanguage(lang, d.body, d.dir === 'rtl'); r.labels = { sun: nameOf(getObj(catalog, 'sun'), lang), earth: t('fly.earth') }; r.bodies.forEach(b => { b.name = bodyName(b.id); }); }, [lang]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeFlight(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  // ---- touch: one finger looks around, two fingers zoom, a tap picks a star
  const ptrs = useRef(new Map<number, { x: number; y: number }>()), g = useRef({ moved: 0, t0: 0, pinch: 0 });
  const onDown = (e: React.PointerEvent) => {
    if (e.isPrimary) ptrs.current.clear();
    (e.target as Element).setPointerCapture?.(e.pointerId); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) { g.current.moved = 0; g.current.t0 = performance.now(); } g.current.pinch = 0;
  };
  const onMove = (e: React.PointerEvent) => {
    const p = ptrs.current.get(e.pointerId), r = fr.current; if (!p || !r) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.current.size === 1) {
      g.current.moved += Math.abs(dx) + Math.abs(dy); if (g.current.moved <= 6) return;
      // A real drag while the phone steers means "let me steer by hand": switch to dragging, from where the view is now.
      if (useApp.getState().mode === 'sensor') { if (g.current.moved < 18) return; void toggleSensors(); r.mode = 'touch'; }
      r.drag(dx, dy); setHint(false);
    }
    else if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (g.current.pinch) r.zoomBy(d / g.current.pinch); g.current.pinch = d; g.current.moved = 99;
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const was = ptrs.current.size; ptrs.current.delete(e.pointerId); g.current.pinch = 0; const r = fr.current;
    if (!r || was !== 1 || g.current.moved >= 6 || performance.now() - g.current.t0 > 450) return;
    const b = box.current!.getBoundingClientRect(); setPicked(r.pick(e.clientX - b.left, e.clientY - b.top)); setHint(false);
  };
  // Edge arrows (home, target) keep clear of the panels at the bottom.
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => { const r = fr.current, el = foot.current, b = box.current; if (r && el && b) r.insetBottom = b.getBoundingClientRect().bottom - el.getBoundingClientRect().top; });
  const onWheel = (e: React.WheelEvent) => fr.current?.zoomBy(Math.exp(-e.deltaY * 0.0015));

  const sp = spRef.current, r = fr.current;
  const name = (i: number | null) => { if (i === null || !sp) return ''; if (i < 0) return r?.bodies[-i - 1]?.name ?? tt('fly.earth'); return flightName(sp, catalog, i, lang) || tt('fly.unnamed'); };
  const go = (i: number) => { setArrival(null); setCruise(0); setPicked(null); setHint(false); vibrate(15); r?.flyTo(i); };
  const speed = (c: number) => { setArrival(null); setCruise(c); setHint(false); r?.setCruise(c); if (c) vibrate(10); };
  const choice = picked ?? (hud && hud.phase !== 'auto' && hud.phase !== 'turn' && hud.aim !== null && hud.aim !== hud.target ? hud.aim : null);
  const flying = hud?.phase === 'auto' || hud?.phase === 'turn' || hud?.phase === 'launch' || hud?.phase === 'land';
  const atHome = !!hud && !!r && Math.hypot(r.obs[0] - r.home[0], r.obs[1] - r.home[1], r.obs[2] - r.home[2]) < 0.002 / AU_PER_PC;

  // Title and line under it.
  let title = '', sub = '';
  if (hud) {
    sub = tt('fly.fromSun', { d: fmtDist(hud.fromSun) });
    if (hud.phase === 'launch') title = tt('fly.launch');
    else if (hud.phase === 'land') title = tt('fly.landing');
    else if (flying && hud.target !== null) title = tt(hud.phase === 'turn' ? 'fly.turning' : 'fly.flyingTo', { name: name(hud.target) });
    else if (hud.phase === 'arrived' && hud.target !== null) title = name(hud.target);
    else if (hud.phase === 'free') title = tt('fly.free');
    else title = hud.fromSun * AU_PER_PC < 50 ? tt('fly.nearEarth') : tt('fly.deep');
  }
  // What the Sun looks like from where the ship is.
  let sunLine = '';
  if (arrival && r && arrival.i >= 0) {
    const o = r.obs, d = Math.hypot(...o), m = apparentMag(4.83, d), con = getObj(catalog, 'con:' + constellationOf([-o[0], -o[1], -o[2]]));
    sunLine = m <= 6.5 ? tt('fly.sunFrom', { m: fmtNum(m, 1).replace('-', '−'), con: con ? nameOf(con, lang) : '' }) : tt('fly.sunFromFaint', { m: fmtNum(m, 1) });
  }
  const arrivalTiles = arrival && arrival.i < 0 && r ? (() => {
    // A planet (or the Moon, or Earth): its size, its day and its moons, from NASA's fact sheets.
    const B = r.bodies[-arrival.i - 1], f = PLANETS[B.id], km = B.id === 'earth' ? EARTH_KM : f.body.diameterKm;
    return { kind: tt(B.id === 'moon' ? 'kind.moon' : 'kind.planet'), tiles: [
      { v: tt('u.km', { n: fmtNum(km) }), k: tt('p.diameter') },
      { v: B.id === 'earth' ? tt('u.hours', { n: 24 }) : f.body.dayHours < 100 ? tt('u.hours', { n: fmtSmart(f.body.dayHours) }) : tt('u.days', { n: fmtSmart(f.body.dayHours / 24) }), k: tt('d3.day') },
      B.id === 'moon' ? { v: fmtDist(Math.hypot(B.pos[0] - r.home[0], B.pos[1] - r.home[1], B.pos[2] - r.home[2])), k: tt('small.fromEarth') } : { v: fmtNum(B.id === 'earth' ? 1 : f.body.moons), k: tt('p.moons') },
    ] };
  })() : arrival ? (() => {
    const ty = starType(arrival.ph.tempK, null), kind = tt(`d3.size.${arrival.ph.radiusSun > 100 ? 'super' : arrival.ph.radiusSun > 8 ? 'giant' : ty.size}` as StringKey, { c: tt(`d3.col.${ty.colour}` as StringKey) });
    return { kind, tiles: [
      { v: tt('d3.times', { n: fmtSmart(arrival.ph.radiusSun) }), k: tt('d3.sizeVsSun') },
      { v: tt('u.c', { n: fmtNum(Math.round((arrival.ph.tempK - 273) / 100) * 100) }), k: tt('f.temp') },
      { v: tt('d3.times', { n: arrival.ph.lumSun < 10 ? fmtSmart(arrival.ph.lumSun) : arrival.ph.lumSun < 1e6 ? fmtNum(arrival.ph.lumSun, 0) : compact(arrival.ph.lumSun) }), k: tt('fly.lum') },
    ] };
  })() : null;

  return (
    <div className={'fl' + (on && !landing ? ' on' : '') + (hud ? ' ready' : '')} ref={box} role="dialog" aria-label={tt('fly.open')} lang={lang}>
      <canvas className="fl-gl" ref={glRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel} />
      <canvas className="fl-lbl" ref={lblRef} />
      {!hud && <div className="fl-loading">{tt('fly.loading')}</div>}
      <div className="fl-ui">
        <button className="round glass fl-close" aria-label={tt('common.close')} onClick={closeFlight}><Icon name="close" size={18} /></button>
        <button className={'round glass fl-mode' + (mode === 'sensor' ? ' on' : '')} aria-label={tt(mode === 'sensor' ? 'sky.drag' : 'sky.point')} onClick={() => void toggleSensors()}>
          <Icon name={mode === 'sensor' ? 'compass' : 'hand'} size={18} />
        </button>
        {hud && <div className="fl-head">
          <div className="eyebrow plain">{sub}</div>
          <h1 className="display">{title}</h1>
        </div>}
        {hud && <div className="fl-foot" ref={foot}>
          {hint && <div className="fl-hint">{tt('fly.hint')}</div>}
          {arrival && arrivalTiles && hud.phase === 'arrived' && <div className="fl-card glass" onClick={() => setArrival(null)}>
            <div className="eyebrow plain">{tt('fly.arrived')} · {arrivalTiles.kind}</div>
            <div className="tiles three">{arrivalTiles.tiles.map((x, i) => <div className="tile" key={i}><Fit>{x.v}</Fit><span>{x.k}</span></div>)}</div>
            {arrival.i >= 0 && <p className="fl-fact">{sunLine} {tt('fly.lightAge', { t: lightTime(Math.hypot(...r!.posOf(arrival.i))) })}{arrival.facts ? '' : ' ' + tt('fly.estimate')}</p>}
            {arrival.i >= 0 && sp && (() => { const pr = pairOf(sp, arrival.i); return pr && pr.i >= 0 ? <p className="fl-fact">{tt('fly.binary', { name: name(pr.i), y: fmtNum(Math.round(pr.years)), au: fmtNum(pr.au) })}</p> : null; })()}
            {arrival.i < 0 && <p className="fl-fact">{tt('fly.sunLight', { t: lightTime(Math.hypot(...r!.posOf(arrival.i))) })}</p>}
          </div>}
          <div className="fl-sheet glass">
            {!(arrival && hud.phase === 'arrived') && <div className="tiles three">
              <div className="tile"><Fit>{hud.speedC > 1e-7 ? fmtSpeed(hud.speedC) : tt('fly.stopped')}</Fit><span>{tt('fly.speed')}</span></div>
              {hud.phase === 'launch' || hud.phase === 'land' || hud.fromEarth < 2e6 / 3.0857e13
                ? <div className="tile"><Fit>{tt('u.km', { n: fmtNum(Math.max(0, Math.round(hud.fromEarth * 3.0857e13 - EARTH_KM / 2))) })}</Fit><span>{tt('fly.height')}</span></div>
                : flying
                ? <div className="tile"><Fit>{fmtDist(hud.left)}</Fit><span>{tt('fly.left')}</span></div>
                : <div className="tile"><Fit>{fmtDist(hud.nearD)}</Fit><span>{name(hud.near)}</span></div>}
              {flying && hud.phase !== 'launch' && hud.phase !== 'land'
                ? <div className="tile"><Fit>{lightTime(hud.trip)}</Fit><span>{tt('fly.lightTakes')}</span></div>
                : <div className="tile"><Fit>{fmtDist(hud.fromSun)}</Fit><span>{tt('fly.fromSun', { d: '' }).trim()}</span></div>}
            </div>}
            <div className="fl-speeds" role="group" aria-label={tt('fly.speeds')}>
              <button className={cruise === 0 && !flying ? 'on' : ''} onClick={() => speed(0)}>{tt('fly.stop')}</button>
              {SPEEDS.map(c => <button key={c} className={cruise === c && !flying ? 'on' : ''} aria-label={c < 0.001 ? tt('fly.probe') : undefined} onClick={() => speed(c)}>{c < 0.001 ? <Icon name="rocket" size={17} /> : speedLabel(c)}</button>)}
            </div>
            <div className="fl-slider">
              <Icon name="rocket" size={15} />
              <input type="range" min={0} max={1000} step={1} value={toSlider(cruise || slid)} aria-label={tt('fly.speed')} aria-valuetext={fmtSpeed(cruise || slid)}
                onChange={e => { const c = fromSlider(+e.target.value); setSlid(c); speed(c); }} />
              <b className={cruise ? '' : 'off'}>{fmtSpeed(cruise || slid)}</b>
            </div>
            <div className="fl-actions">
              {flying || hud.phase === 'free'
                ? <button className="primary fl-stop" onClick={() => { setCruise(0); r?.stop(); vibrate(20); }}><Icon name="pause" size={18} />{tt('fly.stop')}</button>
                : choice !== null && (choice !== 0 || hud.fromSun * AU_PER_PC > 2)
                ? <button className="primary" onClick={() => go(choice!)}><Icon name="go" size={18} />{tt('fly.toName', { name: name(choice) })}</button>
                : <button className="primary" disabled><Icon name="go" size={18} />{tt('fly.to')}</button>}
              {!atHome && !(flying && hud.target === -1) && <button className="secondary" onClick={() => { setArrival(null); setCruise(0); setPicked(null); vibrate(15); r?.land(); }}>{tt('fly.home')}</button>}
            </div>
          </div>
          <p className="fl-note">{tt('fly.note')}</p>
        </div>}
      </div>
    </div>
  );
}
