// Development page that mounts only the sky and its card (no other screens). Open /dev-sky.html.
import '@fontsource/inter/latin-400.css'; import '@fontsource/inter/latin-500.css'; import '@fontsource/inter/latin-600.css'; import '@fontsource/marcellus/latin-400.css';
import '@fontsource/heebo/hebrew-400.css'; import '@fontsource/heebo/hebrew-500.css'; import '@fontsource/heebo/hebrew-600.css'; import '@fontsource/frank-ruhl-libre/hebrew-400.css';
import './styles.css';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { boot } from './boot';
import { useApp } from './core/store';
import { Chrome, SkyView } from './ui/SkyView';
import { ObjectPage, ObjectSheet } from './ui/ObjectViews';
import { skyRef } from './ui/common';

function Dev() {
  const catalog = useApp(s => s.catalog), selected = useApp(s => s.selected), top = useApp(s => s.stack[s.stack.length - 1]);
  useEffect(() => { void boot(); (window as unknown as Record<string, unknown>).app = useApp; (window as unknown as Record<string, unknown>).sky = skyRef; }, []);
  if (!catalog) return <div className="app"><div className="center">loading</div></div>;
  return <div className="app"><SkyView /><Chrome />{selected && !top && <ObjectSheet />}{top?.name === 'object' && <ObjectPage id={top.id} key={top.id} />}</div>;
}
createRoot(document.getElementById('root')!).render(<Dev />);
