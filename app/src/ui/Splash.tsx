import { ConFigure } from './Pictures';
// Opening screen: the Starloom mark weaves itself while the app loads. A new user goes on to the first-launch screens;
// everyone else goes straight to the sky.
import { useEffect, useState } from 'react';
import { useT } from '../core/i18n';
import { opening, resumedAfterUpdate, updateChecked } from '../boot';
import { resumeLookingAround } from './SkyView';
import { assetUrl } from '../core/catalog';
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
  const tt = useT(), [go, setGo] = useState(resumedAfterUpdate), [woven, setWoven] = useState(resumedAfterUpdate);
  // A new user goes on from here to two short screens (place, pointing the phone). Everyone else chooses how to look around right away.
  const [first] = useState(isFirstLaunch), [steps, setSteps] = useState(false);
  // The weaving waits a moment for the update check: if a newer build is about to replace this page, that should happen before the animation.
  useEffect(() => {
    if (go) return; let live = true; const start = () => { if (live) setGo(true); };
    const id = window.setTimeout(start, HOLD); void updateChecked.then(start);
    return () => { live = false; window.clearTimeout(id); };
  }, []);
  useEffect(() => { if (!go || woven) return; opening.begun = true; const id = window.setTimeout(() => setWoven(true), 1750); return () => window.clearTimeout(id); }, [go]);
  // Someone who has been here before goes straight on to the sky once the mark is woven and the data is in, after a moment to see the logo.
  useEffect(() => { if (first || !woven || !ready) return; const id = window.setTimeout(() => { onDone(); void resumeLookingAround(); }, 1500); return () => window.clearTimeout(id); }, [woven, ready]);
  const [goal, setGoal] = useState<'sky' | 'tonight' | 'learn'>('sky');
  if (steps) return <FirstSteps goal={goal} onDone={onDone} />;
  if (woven && ready && first) return (
    <div className="splash welcome">
      <div className="welcome-sky" style={{ backgroundImage: `url("${assetUrl('welcome.webp')}")` }}>
        <Icon name="sky" size={34} /><div className="wordmark in">STARLOOM</div>
        <ConFigure contain id="con:UMa" w={250} h={180} pad={0.15} />
      </div>
      <h1>{tt('welcome.ask')}</h1>
      <div className="choices">
        {(['sky', 'tonight', 'learn'] as const).map(k => <button className="card" key={k} aria-pressed={goal === k} onClick={() => setGoal(k)}>
          <Icon name={k === 'sky' ? 'compass' : k === 'tonight' ? 'moon' : 'book'} />{tt(`welcome.${k}`)}
          <span>{goal === k && <Icon name="check" size={17} />}</span>
        </button>)}
        <button className="primary" onClick={() => setSteps(true)}>{tt('welcome.next')}</button>
      </div>
      <div className="first-dots in" aria-hidden="true"><i className="on" /><i /><i /></div>
    </div>
  );
  return (
    <div className="splash">
      {go ? <Logo size={210} animate={!resumedAfterUpdate} /> : <div style={{ width: 210, height: 210 }} aria-hidden="true" />}
      <h1 className={'wordmark' + (woven ? ' in' : '')}>{tt('app.name').toUpperCase()}</h1>
      <p className={'tag' + (woven ? ' in' : '')}>{tt('start.tagline')}</p>
      <div className="start" />
      {first && <div className={'first-dots' + (woven && ready ? ' in' : '')} aria-hidden="true"><i className="on" /><i /><i /></div>}
    </div>
  );
}
