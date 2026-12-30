import { PlanetLab } from './ui/PlanetLab';
import { AboutScreen } from './ui/AboutScreen';
import { useEffect, useState } from 'react';
import { boot } from './boot';
import { useApp, type Screen } from './core/store';
import { useT } from './core/i18n';
import { Chrome, SkyView } from './ui/SkyView';
import { ObjectPage, ObjectSheet } from './ui/ObjectViews';
import { FindScreen } from './ui/FindScreen';
import { NightPage, TonightScreen } from './ui/TonightScreen';
import { GalleryScreen, MythPage, LearnScreen, TopicScreen, LessonPage } from './ui/LearnScreens';
import { PracticeScreen } from './ui/Practice';
import { EventCalendar } from './ui/EventCalendar';
import { LocationScreen, SettingsScreen, ProfileScreen } from './ui/SettingsScreens';
import { TourOverlay, useTour } from './ui/Tour';
import { ARLayer, GuideOverlay, Paywall, TimePanel, Toast } from './ui/Overlays';
import { Splash } from './ui/Splash';
import { IntroOverlay } from './ui/Intro';
import { CalibrateScreen } from './ui/FirstSteps';
import { ArrivalWatcher, Celebration } from './ui/Celebration';
import { SavedScreen } from './ui/SavedScreen';
import { BuyStarScreen, GiftScreen } from './ui/NamingScreens';
import { Object3DView } from './ui/Object3DView';
import { WhenScreen } from './ui/WhenScreen';
import { FlightView } from './ui/FlightView';

function screenFor(s: Screen) {
  switch (s.name) {
    case 'lab': return <PlanetLab compare={s.compare} />;
    case 'find': return <FindScreen />;
    case 'tonight': return <TonightScreen />;
    case 'night': return <NightPage part={s.part} off={s.off} key={s.part} />;
    case 'learn': return <LearnScreen />;
    case 'lesson': return <LessonPage id={s.id} />;
    case 'lessons': return <TopicScreen topic={s.topic} />;
    case 'practice': return <PracticeScreen />;
    case 'gallery': return <GalleryScreen kind={s.kind ?? 'stars'} key={s.kind ?? 'stars'} />;
    case 'myth': return <MythPage id={s.id} key={s.id} />;
    case 'object': return <ObjectPage id={s.id} key={s.id} />;
    case 'calendar': return <EventCalendar at={s.at} />;
    case 'profile': return <ProfileScreen />;
    case 'settings': return <SettingsScreen />;
    case 'about': return <AboutScreen />;
    case 'location': return <LocationScreen />;
    case 'calibrate': return <CalibrateScreen />;
    case 'saved': return <SavedScreen />;
    case 'buy': return <BuyStarScreen id={s.id} key={s.id} />;
    case 'gift': return <GiftScreen gid={s.gid} key={s.gid} />;
    case 'when': return <WhenScreen id={s.id} key={s.id} />;
  }
}

export function App() {
  const tt = useT(), [failed, setFailed] = useState(false);
  // `?nosplash` skips the opening screen (used by automated screenshots).
  const [started, setStarted] = useState(() => new URLSearchParams(location.search).has('nosplash'));
  const catalog = useApp(s => s.catalog), stack = useApp(s => s.stack), night = useApp(s => s.night);
  const selected = useApp(s => s.selected), timePanel = useApp(s => s.timePanel), guiding = useApp(s => !!s.guide && s.mode === 'sensor');
  const touring = useTour(s => s.on);
  useEffect(() => { boot().catch(() => setFailed(true)); }, []);
  if (failed) return <div className="app"><div className="center"><h1 className="display" style={{ fontSize: 34, color: 'var(--gold)' }}>{tt('app.name')}</h1><p className="muted">{tt('app.loadError')}</p></div></div>;
  const top = stack[stack.length - 1], onSky = !top;
  return (
    <div className="app">
      {catalog && <>
        <ARLayer />
        <SkyView />
        <Chrome />
        {onSky && selected && !timePanel && !guiding && !touring && <ObjectSheet />}
        {onSky && !touring && <GuideOverlay />}
        <TourOverlay hidden={!onSky} />
        {onSky && <TimePanel />}
        {top && screenFor(top)}
        <Object3DView />
        <FlightView />
        <ArrivalWatcher />
        <Celebration />
        <IntroOverlay />
        <Toast />
        <Paywall />
      </>}
      {/* One opening screen from the first moment until the user starts: it keeps its place while the data loads, so its animation plays once. */}
      {!started && <Splash ready={!!catalog} onDone={() => setStarted(true)} />}
      {night && <div className="night-veil" />}
    </div>
  );
}
