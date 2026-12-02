// Languages.
//
// To add a language:
//   1. Copy en.ts to <code>.ts and translate the values (TypeScript flags any missing key).
//   2. Register it in LANGS below (name, direction, fonts).
//   3. Run the content script with the new code so articles and lessons exist for it:
//        node ../tools/fetch-content.mjs --langs en,he,<code>
//      Object names for many languages already ship in public/data (stars, constellations, planets);
//      anything missing falls back to English automatically.
import { en, type StringKey, type Strings } from './en';
import { useApp } from '../store';
import { invalidateSearch } from '../catalog';

export interface LangDef {
  code: string;
  /** Name of the language in that language. */
  name: string;
  dir: 'ltr' | 'rtl';
  /** CSS font stacks: display for titles and sky labels, body for everything else. */
  display: string;
  body: string;
  load: () => Promise<Strings>;
}

export const LANGS: Record<string, LangDef> = {
  en: { code: 'en', name: 'English', dir: 'ltr', display: "'Marcellus', Georgia, serif", body: "'Inter', system-ui, sans-serif", load: async () => en },
  he: { code: 'he', name: 'עברית', dir: 'rtl', display: "'Frank Ruhl Libre', Georgia, serif", body: "'Heebo', system-ui, sans-serif", load: async () => (await import('./he')).he },
};
export const langDef = (code: string): LangDef => LANGS[code] ?? LANGS.en;

let strings: Strings = en;
let active = 'en';

/** Loads and activates a language, updating document direction and fonts. */
export async function setLanguage(code: string) {
  const def = langDef(code);
  strings = await def.load();
  active = def.code;
  const root = document.documentElement;
  root.lang = def.code; root.dir = def.dir;
  root.style.setProperty('--font-display', def.display);
  root.style.setProperty('--font-body', def.body);
  invalidateSearch();
  useApp.setState({ lang: def.code });
}
export const currentLang = () => active;
export const isRtl = () => langDef(active).dir === 'rtl';

/** Translate a key, replacing {placeholders}. Falls back to English, then to the key itself. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = strings[key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
/** Hook form: re-renders the component when the language changes. */
export function useT() { useApp(s => s.lang); return t; }

// ---- formatting -------------------------------------------------------------
/** Locale for dates and times: the app's language, in the regional form the device uses when it is the same
 *  language (so English shows "3 Dec" on a British phone and "Dec 3" on an American one). */
export const loc = () => { const dev = typeof navigator !== 'undefined' ? navigator.language || '' : ''; return active === 'he' ? 'he-IL' : dev.toLowerCase().startsWith(active) ? dev : active; };
export const fmtTime = (d: Date | null | undefined) => d ? new Intl.DateTimeFormat(loc(), { hour: '2-digit', minute: '2-digit', hour12: false }).format(d) : '–';
export const fmtDate = (d: Date) => new Intl.DateTimeFormat(loc(), { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
export const fmtDateShort = (d: Date) => new Intl.DateTimeFormat(loc(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
export function fmtNum(n: number, digits = 0): string {
  return new Intl.NumberFormat(loc(), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}
/** Compact number with sensible precision: 0.45, 8.6, 548, 12,300. */
export function fmtSmart(n: number): string {
  const a = Math.abs(n);
  return fmtNum(n, a < 1 ? 2 : a < 100 ? 1 : 0);
}
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export const compassKey = (az: number) => DIRS[Math.round((((az % 360) + 360) % 360) / 45) % 8];
export const compassShort = (az: number) => t(`dir.${compassKey(az)}` as StringKey);
export const compassName = (az: number) => t(`dirName.${compassKey(az)}` as StringKey);

/** Human duration for time travel: "3 h 20 min", "2 d", "4 y". */
export function fmtDuration(ms: number): string {
  const m = Math.abs(ms) / 60000;
  if (m < 60) return `${Math.round(m)} ${t('time.unit.min')}`;
  if (m < 48 * 60) { const h = Math.floor(m / 60), r = Math.round(m % 60); return r ? `${h} ${t('time.unit.h')} ${r} ${t('time.unit.min')}` : `${h} ${t('time.unit.h')}`; }
  const d = m / 1440;
  if (d < 730) return `${fmtNum(d, d < 10 ? 1 : 0)} ${t('time.unit.d')}`;
  return `${fmtNum(d / 365.25, 1)} ${t('time.unit.y')}`;
}
