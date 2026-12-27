import { useEffect, useState } from 'react';
import { pilot, recordStep } from '../core/pilot';
import { isLive } from '../core/store';
import { useT } from '../core/i18n';

export function Sighting({ aligned = false }: { aligned?: boolean }) {
  const tt = useT(),
    [hidden, hide] = useState(false),
    live = isLive();
  useEffect(() => {
    if (!live) return;
    recordStep('first_target_selected');
    if (aligned) recordStep('target_aligned');
  }, [aligned, live]);
  if (!pilot || hidden || !live || pilot.first_sighting_confirmed) return null;
  return (
    <div className="chips">
      <button
        className="chip on"
        onClick={() => {
          recordStep('first_sighting_confirmed');
          hide(true);
        }}
      >
        {tt('study.found')}
      </button>
      <button className="chip plain" onClick={() => hide(true)}>
        {tt('study.skip')}
      </button>
    </div>
  );
}

export function PilotReport() {
  const tt = useT();
  if (!pilot || !pilot.first_open) return null;
  const start = pilot.first_open,
    confirmed = pilot.first_sighting_confirmed;
  const items = [
    ['pilot.open', start],
    ['pilot.intro', pilot.onboarding_completed],
    ['pilot.target', pilot.first_target_selected],
    ['pilot.guide', pilot.guidance_started],
    ['pilot.aligned', pilot.target_aligned],
    ['pilot.confirm', confirmed],
    ['pilot.lesson', pilot.lesson_completed],
    ['pilot.plus', pilot.subscription_started],
  ] as const;
  return (
    <div className="card padded practice">
      <h2>{tt('pilot.title')}</h2>
      <strong>{tt(!confirmed ? 'pilot.pending' : confirmed - start <= 120000 ? 'pilot.yes' : 'pilot.no')}</strong>
      {items.map(([label, at]) => (
        <div key={label}>
          {tt(label)} · {at ? tt('pilot.sec', { n: Math.round((at - start) / 100) / 10 }) : '—'}
        </div>
      ))}
    </div>
  );
}
