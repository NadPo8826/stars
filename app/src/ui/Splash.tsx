// Opening screen: the Starloom mark weaves itself, then the user chooses how to look around.
// Starting from a tap matters: iOS only shows its motion-access prompt in response to one.
import { useEffect, useState } from 'react';
import { useT } from '../core/i18n';
import { toggleSensors } from './SkyView';
import { Icon } from './icons';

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

export function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const tt = useT(), [woven, setWoven] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setWoven(true), 1750); return () => window.clearTimeout(id); }, []);
  const point = async () => { setBusy(true); await toggleSensors(); onDone(); };
  return (
    <div className="splash">
      <Logo size={210} animate />
      <h1 className={'wordmark' + (woven ? ' in' : '')}>{tt('app.name').toUpperCase()}</h1>
      <p className={'tag' + (woven ? ' in' : '')}>{tt('start.tagline')}</p>
      <div className="start">
        {woven && ready && <>
          <button className="primary" disabled={busy} onClick={point}><Icon name="compass" size={20} />{tt('start.point')}</button>
          <button className="link" onClick={onDone}>{tt('start.drag')}</button>
        </>}
      </div>
    </div>
  );
}
