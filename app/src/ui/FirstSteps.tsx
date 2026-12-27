import { recordStep } from '../core/pilot';
// The two screens a new user sees once, after the opening screen: where they are, and pointing the phone.
// Each one asks for a permission only after saying what it is for, and each can be skipped.
// The compass-calibration picture is shared with the screen of the same name in Settings.
import { useEffect, useRef, useState } from 'react';
import { openTab, pop, push, setLocation, setTrim, startIntro, useApp } from '../core/store';
import { fmtNum, useT } from '../core/i18n';
import { locate, setDeclinationFor } from '../core/sensors';
import { startAlign, toggleSensors } from './SkyView';
import { BackButton } from './common';
import { Icon } from './icons';

const WELCOMED = 'starloom.welcomed';
/** True until the first-launch screens have been finished (or skipped) once on this device. */
export const isFirstLaunch = () => { try { return localStorage.getItem(WELCOMED) !== '1'; } catch { return false; } };
const markWelcomed = () => { try { localStorage.setItem(WELCOMED, '1'); } catch { /* private mode: the screens show again next time */ } };

const stillPlease = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const EIGHT = 'M120 72 C150 30 206 30 206 72 C206 114 150 114 120 72 C90 30 34 30 34 72 C34 114 90 114 120 72 Z';

/** A phone travelling along a figure of eight: the movement that settles a phone's compass. */
export function FigureEight() {
  const still = stillPlease();
  return (
    <svg className="first-art" viewBox="0 0 240 144" aria-hidden="true">
      <path d={EIGHT} fill="none" stroke="#9CCBFF" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="3 6" strokeLinecap="round" />
      <g transform={still ? 'translate(163 41)' : undefined}>
        {!still && <animateMotion dur="3.6s" repeatCount="indefinite" path={EIGHT} />}
        <rect x="-12" y="-21" width="24" height="42" rx="5" fill="#0B1230" stroke="#F2C879" strokeWidth="1.6" />
        <circle cx="0" cy="-4" r="1.5" fill="#FFF6DC" /><circle cx="-5" cy="6" r="1" fill="#FFF6DC" /><circle cx="5" cy="-11" r="1" fill="#FFF6DC" />
      </g>
    </svg>
  );
}

const STARS: [number, number, number][] = [[34, 30, 1.5], [62, 58, 1], [88, 22, 1.9], [120, 44, 1.2], [150, 18, 1.5], [178, 50, 1], [206, 30, 1.8], [104, 70, 1], [160, 76, 1.3], [48, 84, 1.1], [196, 82, 1]];
/** A place on the ground under its own patch of sky. */
function PlaceArt() {
  return (
    <svg className="first-art" viewBox="0 0 240 144" aria-hidden="true">
      <path d="M88 22 L120 44 L150 18 M120 44 L160 76" fill="none" stroke="#9CCBFF" strokeOpacity="0.35" strokeWidth="1" />
      {STARS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#FFF6DC" opacity={0.6 + (i % 3) * 0.2} />)}
      <path d="M14 136 Q120 100 226 136" fill="none" stroke="#9CCBFF" strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M120 120 s-11 -9.700 -11 -17.300 a11 11 0 0 1 22 0 c0 7.600 -11 17.300 -11 17.300 z" fill="#0B1230" stroke="#F2C879" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="120" cy="102.500" r="3.600" fill="#F2C879" />
    </svg>
  );
}

const Dots = ({ at }: { at: number }) => <div className="first-dots" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} className={i === at ? 'on' : ''} />)}</div>;

/** Shown on the opening screen's backdrop. `onDone` closes the opening screen for good. */
export function FirstSteps({ goal, onDone }: { goal: 'sky' | 'tonight' | 'learn'; onDone: () => void }) {
  const tt = useT(), [step, setStep] = useState<1 | 2>(1), [busy, setBusy] = useState(false), [noGps, setNoGps] = useState(false), [picking, setPicking] = useState(false);
  const stackLen = useApp(s => s.stack.length), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // The city list is the ordinary location screen, opened over the sky. Back from it with a city chosen moves on; back without one returns here.
  useEffect(() => { if (picking && stackLen === 0) { setPicking(false); if (useApp.getState().location.source !== 'default') setStep(2); } }, [picking, stackLen]);
  const finish = () => { markWelcomed(); recordStep('onboarding_completed'); onDone(); if (goal === 'sky') startIntro(); else openTab(goal); };
  const fromGps = async () => {
    if (busy) return; setBusy(true); setNoGps(false);
    try { const here = await locate(); setLocation(here); setDeclinationFor(here.lat, here.lon); if (alive.current) setStep(2); }
    catch { if (alive.current) setNoGps(true); }
    if (alive.current) setBusy(false);
  };
  const point = async () => { if (busy) return; setBusy(true); await toggleSensors(); finish(); };
  if (picking) return null;
  return (
    <div className="splash first" key={step}>
      {step === 1 ? <>
        <PlaceArt />
        <h1>{tt('first.placeTitle')}</h1>
        <p>{tt('first.placeText')}</p>
        <div className="start">
          <button className="primary" aria-busy={busy} onClick={() => void fromGps()}><Icon name="pin" size={20} />{busy ? tt('loc.gpsWorking') : tt('loc.useGps')}</button>
          <button className="secondary" onClick={() => { setPicking(true); push({ name: 'location' }); }}>{tt('first.city')}</button>
          <button className="link" onClick={() => setStep(2)}>{tt('first.later')}</button>
        </div>
        <p className="fine" role="status">{noGps ? tt('loc.gpsDenied') : tt('first.placeNote')}</p>
      </> : <>
        <FigureEight />
        <h1>{tt('first.pointTitle')}</h1>
        <p>{tt('first.pointText')}</p>
        <p className="fine">{tt('cal.tip')}</p>
        <div className="start">
          <button className="primary" disabled={busy} onClick={() => void point()}><Icon name="compass" size={20} />{tt('first.allow')}</button>
          <button className="link" disabled={busy} onClick={finish}>{tt('first.later')}</button>
        </div>
      </>}
      <Dots at={step} />
    </div>
  );
}

/** Settings → Compass calibration: the same movement, with the two things that most often throw a compass off. */
export function CalibrateScreen() {
  const tt = useT(), trim = useApp(s => s.compassTrim);
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /><h1>{tt('cal.title')}</h1></div>
        <div className="card padded cal"><FigureEight /></div>
        <ol className="cal-steps">
          <li>{tt('cal.eight')}</li>
          <li>{tt('cal.case')}</li>
        </ol>
        <div className="card padded cal-align">
          <p>{tt('cal.alignHint')}</p>
          <button className="primary" onClick={() => void startAlign()}><Icon name="turn" size={18} />{tt('cal.align')}</button>
          {Math.abs(trim) >= 0.5 && <p className="muted">{tt('cal.now', { v: tt(trim < 0 ? 'align.right' : 'align.left', { d: fmtNum(Math.round(Math.abs(trim))) }) })} · <button className="link" onClick={() => setTrim(0)}>{tt('align.reset')}</button></p>}
        </div>
      </div>
    </div>
  );
}
