// Opening screen: the Starloom mark weaves itself, then the user chooses how to look around.
// Starting from a tap matters: iOS only shows its motion-access prompt in response to one.
import { useEffect, useState } from 'react';
import { useT } from '../core/i18n';
import { opening, resumedAfterUpdate, updateChecked } from '../boot';
import { toggleSensors } from './SkyView';
import { Icon } from './icons';
import { FirstSteps, isFirstLaunch } from './FirstSteps';

// The mark is an astroid (four-point star) made of straight threads strung between four spokes, like string art on a loom.
const K = 13, R = 76, C = 100;
const THREADS: number[][] = [];
for (let q = 0; q < 4; q++) {
  const a0 = q * Math.PI / 2 - Math.PI / 2, a1 = a0 + Math.PI / 2;
  for (let k = 1; k < K; k++) { const t = k / K; THREADS.push([C + Math.cos(a0) * R * t, C + Math.sin(a0) * R * t, C + Math.cos(a1) * R * (1 - t), C + Math.sin(a1) * R * (1 - t)]); }
}
const TIPS = [0, 1, 2, 3].map(q => [C + Math.cos(q * Math.PI / 2) * R, C + Math.sin(q * Math.PI / 2) * R]);

export function Logo({ size = 200, animate = false }: { size?: number; animate?: boolean }) {
  return (
    <svg className={'logo' + (animate ? ' weave' : '')} width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
      {TIPS.map((p, i) => <line key={'s' + i} x1={C} y1={C} x2={p[0]} y2={p[1]} stroke="#9CCBFF" strokeOpacity={0.5} strokeWidth={1} />)}
      {THREADS.map((l, i) => <line key={i} className="thread" x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} pathLength={1} style={{ animationDelay: `${i * 26}ms` }} />)}
      {TIPS.map((p, i) => <circle key={'t' + i} cx={p[0]} cy={p[1]} r={3.4} fill="#FFF6DC" />)}
      <circle cx={C} cy={C} r={4.6} fill="#FFFFFF" />
    </svg>
  );
}

/** The longest the weaving waits for the update check, in ms. */
const HOLD = 700;

export function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  // After an update that reloaded the page mid-animation, the mark is shown finished instead of weaving a second time.
  const tt = useT(), [go, setGo] = useState(resumedAfterUpdate), [woven, setWoven] = useState(resumedAfterUpdate), [busy, setBusy] = useState(false);
  // A new user goes on from here to two short screens (place, pointing the phone). Everyone else chooses how to look around right away.
  const [first] = useState(isFirstLaunch), [steps, setSteps] = useState(false);
  // The weaving waits a moment for the update check: if a newer build is about to replace this page, that should happen before the animation.
  useEffect(() => {
    if (go) return; let live = true; const start = () => { if (live) setGo(true); };
    const id = window.setTimeout(start, HOLD); void updateChecked.then(start);
    return () => { live = false; window.clearTimeout(id); };
  }, []);
  useEffect(() => { if (!go || woven) return; opening.begun = true; const id = window.setTimeout(() => setWoven(true), 1750); return () => window.clearTimeout(id); }, [go]);
  const point = async () => { setBusy(true); await toggleSensors(); onDone(); };
  if (steps) return <FirstSteps onDone={onDone} />;
  return (
    <div className="splash">
      {go ? <Logo size={210} animate={!resumedAfterUpdate} /> : <div style={{ width: 210, height: 210 }} aria-hidden="true" />}
      <h1 className={'wordmark' + (woven ? ' in' : '')}>{tt('app.name').toUpperCase()}</h1>
      <p className={'tag' + (woven ? ' in' : '')}>{tt('start.tagline')}</p>
      <div className="start">
        {woven && ready && first && <button className="primary only" onClick={() => setSteps(true)}>{tt('start.begin')}</button>}
        {woven && ready && !first && <>
          <button className="primary" disabled={busy} onClick={point}><Icon name="compass" size={20} />{tt('start.point')}</button>
          <button className="link" onClick={onDone}>{tt('start.drag')}</button>
        </>}
      </div>
      {first && <div className={'first-dots' + (woven && ready ? ' in' : '')} aria-hidden="true"><i className="on" /><i /><i /></div>}
    </div>
  );
}
