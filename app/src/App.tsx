import { useEffect, useState } from 'react';
import { boot } from './boot';
import { useApp, type Screen } from './core/store';
import { useT } from './core/i18n';
import { Chrome, SkyView } from './ui/SkyView';
import { ObjectPage, ObjectSheet } from './ui/ObjectViews';
import { FindScreen } from './ui/FindScreen';
import { TonightScreen } from './ui/TonightScreen';
import { GalleryScreen, LearnScreen, LessonPage } from './ui/LearnScreens';
import { LocationScreen, SettingsScreen } from './ui/SettingsScreens';
import { ARLayer, GuideOverlay, Paywall, TimePanel, Toast } from './ui/Overlays';

function screenFor(s: Screen) {
  switch (s.name) {
    case 'find': return <FindScreen />;
    case 'tonight': return <TonightScreen />;
    case 'learn': return <LearnScreen />;
    case 'lesson': return <LessonPage id={s.id} />;
    case 'gallery': return <GalleryScreen />;
    case 'object': return <ObjectPage id={s.id} key={s.id} />;
    case 'settings': return <SettingsScreen />;
    case 'location': return <LocationScreen />;
  }
}

export function App() {
  const tt = useT(), [failed, setFailed] = useState(false);
  const catalog = useApp(s => s.catalog), stack = useApp(s => s.stack), night = useApp(s => s.night);
  const selected = useApp(s => s.selected), timePanel = useApp(s => s.timePanel), guiding = useApp(s => !!s.guide && s.mode === 'sensor');
  useEffect(() => { boot().catch(() => setFailed(true)); }, []);
  if (!catalog) return <div className="app"><div className="center"><h1 className="display" style={{ fontSize: 34, color: 'var(--gold)' }}>{tt('app.name')}</h1><p className="muted">{failed ? tt('app.loadError') : tt('app.loading')}</p></div></div>;
  const top = stack[stack.length - 1], onSky = !top;
  return (
    <div className="app">
      <ARLayer />
      <SkyView />
      <Chrome />
      {onSky && selected && !timePanel && !guiding && <ObjectSheet />}
      {onSky && <GuideOverlay />}
      {onSky && <TimePanel />}
      {top && screenFor(top)}
      <Toast />
      <Paywall />
      {night && <div className="night-veil" />}
    </div>
  );
}
