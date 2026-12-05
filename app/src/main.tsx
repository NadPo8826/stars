import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/marcellus/latin-400.css';
import '@fontsource/heebo/hebrew-400.css';
import '@fontsource/heebo/hebrew-500.css';
import '@fontsource/heebo/hebrew-600.css';
import '@fontsource/heebo/latin-400.css';
import '@fontsource/heebo/latin-500.css';
import '@fontsource/heebo/latin-600.css';
import '@fontsource/frank-ruhl-libre/hebrew-400.css';
import '@fontsource/frank-ruhl-libre/hebrew-500.css';
import '@fontsource/frank-ruhl-libre/latin-400.css';
import '@fontsource/frank-ruhl-libre/latin-500.css';
// certificate faces (the font files themselves are only fetched when a certificate is drawn)
import '@fontsource/frank-ruhl-libre/hebrew-700.css';
import '@fontsource/frank-ruhl-libre/latin-700.css';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-400-italic.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { connectStore } from './core/storeProvider';

// Development handle for poking at state from the browser console.
if (import.meta.env.DEV) {
  void import('./core/store').then(m => { (window as unknown as Record<string, unknown>).app = m.useApp; });
  void import('./ui/common').then(m => { (window as unknown as Record<string, unknown>).sky = m.skyRef; });
}

// In the phone apps, purchases go to the App Store / Google Play. Until that answers, the tier stays free.
void connectStore().catch(() => { /* the store could not be set up: the app stays on the free tier */ });

createRoot(document.getElementById('root')!).render(<App />);
