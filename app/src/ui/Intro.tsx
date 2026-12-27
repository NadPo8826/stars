// A short first tour of the sky screen: each step lights up one real control and says what it does.
// It runs once, after the first-launch screens, and again from Settings whenever the user asks for it.
import { useEffect, useLayoutEffect, useState } from 'react';
import { useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { stopIntro, useApp } from '../core/store';

type Step = { key: string; target: string | null; round?: boolean };
const STEPS: Step[] = [
  { key: 'sky', target: null },
  { key: 'mode', target: '.modebtn', round: true },
  { key: 'top', target: '.topbar > .row-gap:first-child' },
  { key: 'fly', target: '.flybtn', round: true },
  { key: 'eye', target: '.eyegear' },
  { key: 'dock', target: '.dock' },
];
type Box = { x: number; y: number; w: number; h: number };
const PAD = 6;

export function IntroOverlay() {
  const tt = useT(), on = useApp(s => s.intro), sensor = useApp(s => s.mode === 'sensor');
  const [at, setAt] = useState(0), [box, setBox] = useState<Box | null>(null), step = STEPS[at];
  useEffect(() => { if (on) setAt(0); }, [on]);
  // The lit area follows the real control, so it stays right on any screen size and after a rotation.
  useLayoutEffect(() => {
    if (!on) return;
    const measure = () => {
      const el = step.target ? document.querySelector(step.target) : null, r = el?.getBoundingClientRect();
      setBox(r && r.width ? { x: r.left - PAD, y: r.top - PAD, w: r.width + 2 * PAD, h: r.height + 2 * PAD } : null);
    };
    measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure);
  }, [on, step]);
  if (!on) return null;
  const last = at === STEPS.length - 1, vh = window.innerHeight, above = !!box && box.y + box.h / 2 > vh / 2;
  const place = !box ? { top: '56%' } : above ? { bottom: vh - box.y + 12 } : { top: box.y + box.h + 12 };
  const text = step.key === 'sky' && sensor ? 'intro.skyPhone' : `intro.${step.key}`;
  return (
    <div className="intro" role="dialog" aria-modal="true" aria-label={tt('intro.name')}>
      {box ? <div className="intro-hole" style={{ left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: step.round ? box.h / 2 : Math.min(32, box.h / 2) }} /> : <div className="intro-dim" />}
      <section className="intro-card glass" style={place} key={at}>
        <h2>{tt(`intro.${step.key}Title` as StringKey)}</h2>
        <p>{tt(text as StringKey)}</p>
        <div className="intro-foot">
          {last ? <span /> : <button className="link" onClick={stopIntro}>{tt('intro.skip')}</button>}
          <span className="first-dots" aria-label={tt('intro.count', { n: at + 1, of: STEPS.length })}>{STEPS.map((_, i) => <i key={i} className={i === at ? 'on' : ''} />)}</span>
          <button className="primary" autoFocus onClick={() => (last ? stopIntro() : setAt(at + 1))}>{tt(last ? 'intro.end' : 'intro.next')}</button>
        </div>
      </section>
    </div>
  );
}
