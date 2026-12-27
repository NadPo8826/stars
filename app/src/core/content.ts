// Encyclopedia text for object pages.
//
// Three sources, tried in this order:
//   1. Bundled packs (public/content/<lang>/<group>.json), built by tools/fetch-content.mjs: work offline.
//   2. Live Wikipedia in the user's language, for objects or languages that are not bundled (cached on the device).
//   3. The bundled English article, clearly marked as a fallback.
// Lessons (public/content/<lang>/lessons.json) are loaded here too.
import { assetUrl } from './catalog';
import { useApp } from './store';
import type { ObjId } from './types';

export interface ArticleImage { file: string; w: number; h: number; artist: string; license: string; source: string; }
export interface Article {
  title: string; url: string; summary: string;
  sections: { h: string; level: number; text: string }[];
  image: ArticleImage | null;
  /** Language the text is actually in (may differ from the requested one). */
  lang: string;
  live?: boolean;
}
export interface StarFacts { distLy?: number; spectral?: string; radiusSun?: number; massSun?: number; lumSun?: number; tempK?: number; }
export interface Lesson {
  id: string; cat: 'basics' | 'stars' | 'constellations' | 'planets' | 'myths'; minutes: number;
  title: string; subtitle: string; intro: string;
  steps: { title: string; text: string }[]; body: { h: string; text: string }[];
  tip: string; target: ObjId | null; related: ObjId[];
}

const groupOf = (id: ObjId) => id === 'sun' || id === 'moon' || id.startsWith('planet:') ? 'solar' : id.startsWith('star:') ? 'stars' : id.startsWith('con:') ? 'constellations' : id.startsWith('dso:') ? 'dsos' : null;
const packs = new Map<string, Promise<Record<string, Omit<Article, 'lang'>>>>();
function pack(lang: string, group: string) {
  const key = `${lang}/${group}`;
  if (!packs.has(key)) packs.set(key, fetch(assetUrl(`content/${key}.json`)).then(r => r.ok ? r.json() : {}).catch(() => ({})));
  return packs.get(key)!;
}

const DROP: Record<string, string[]> = {
  en: ['References', 'Notes', 'Footnotes', 'Citations', 'See also', 'External links', 'Further reading', 'Bibliography', 'Sources', 'Gallery', 'Explanatory notes'],
  he: ['ראו גם', 'קישורים חיצוניים', 'הערות שוליים', 'לקריאה נוספת', 'ביאורים', 'גלריה', 'מקורות'],
};
/** Turns a TextExtracts plain-text article ("== Heading ==" markers) into sections, dropping reference boilerplate. */
export function parseExtract(text: string, lang: string): { summary: string; sections: Article['sections'] } {
  const drop = new Set([...(DROP[lang] ?? []), ...DROP.en]), sections: Article['sections'] = [];
  const parts = text.split(/^(={2,4})\s*(.+?)\s*\1\s*$/m);
  const tidy = (s: string) => s.split('\n').filter(l => !l.includes('\\displaystyle')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const summary = tidy(parts[0] || '').split('\n\n').slice(0, 3).join('\n\n');
  let skipLevel = 0, total = summary.length;
  for (let i = 1; i + 2 < parts.length; i += 3) {
    const level = parts[i].length, h = parts[i + 1], body = tidy(parts[i + 2] || '');
    if (skipLevel && level > skipLevel) continue; skipLevel = 0;
    if (drop.has(h)) { skipLevel = level; continue; }
    if (!body && level > 2) continue;
    if (total > 30000) break;
    sections.push({ h, level, text: body }); total += body.length;
  }
  return { summary, sections: sections.filter((s, i) => s.text || (sections[i + 1] && sections[i + 1].level > s.level)) };
}

const liveKey = (id: ObjId, lang: string) => `starloom.wiki.${lang}.${id}`;
async function liveArticle(id: ObjId, lang: string): Promise<Article | null> {
  const titles = useApp.getState().catalog?.wikiTitles[id]; const title = titles?.[lang]; if (!title) return null;
  try { const c = localStorage.getItem(liveKey(id, lang)); if (c) return JSON.parse(c); } catch { /* no cache */ }
  const api = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(title)}`;
  const r = await fetch(api); if (!r.ok) return null;
  const page = (await r.json())?.query?.pages?.[0]; if (!page?.extract) return null;
  const art: Article = { title: page.title, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`, ...parseExtract(page.extract, lang), image: null, lang, live: true };
  try { localStorage.setItem(liveKey(id, lang), JSON.stringify(art)); } catch { /* cache is best-effort */ }
  return art;
}

export type ArticleResult = { article: Article | null; state: 'ok' | 'fallback' | 'offline' | 'none' };
/** Best available article for an object in the requested language. */
export async function getArticle(id: ObjId, lang: string): Promise<ArticleResult> {
  const group = groupOf(id); if (!group) return { article: null, state: 'none' };
  const own = (await pack(lang, group))[id];
  const en = lang === 'en' ? own : (await pack('en', group))[id];
  // The lead photo is language-neutral, so reuse the English pack's image when the local one has none.
  if (own) return { article: { ...own, image: own.image ?? en?.image ?? null, lang }, state: 'ok' };
  let offline = false;
  try { const live = await liveArticle(id, lang); if (live) return { article: { ...live, image: en?.image ?? null }, state: 'ok' }; } catch { offline = true; }
  if (en) return { article: { ...en, lang: 'en' }, state: 'fallback' };
  if (lang !== 'en') { try { const live = await liveArticle(id, 'en'); if (live) return { article: live, state: 'fallback' }; } catch { offline = true; } }
  return { article: null, state: offline ? 'offline' : 'none' };
}
export const imageUrl = (img: ArticleImage) => assetUrl('content/' + img.file);

let factsP: Promise<Record<string, StarFacts>> | null = null;
export function starFacts(id: ObjId): Promise<StarFacts | null> {
  return allStarFacts().then(f => f[id] ?? null);
}
/** Measured data for the stars that have it, by object id. */
export function allStarFacts(): Promise<Record<string, StarFacts>> {
  factsP ??= fetch(assetUrl('content/facts.json')).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  return factsP;
}

const lessonP = new Map<string, Promise<Lesson[]>>();
/** Lessons in the requested language, falling back to English when that language has none yet. */
export function getLessons(lang: string): Promise<Lesson[]> {
  const load = (l: string) => fetch(assetUrl(`content/${l}/lessons.json`)).then(r => r.ok ? r.json() as Promise<Lesson[]> : []).catch(() => [] as Lesson[]);
  if (!lessonP.has(lang)) lessonP.set(lang, load(lang).then(ls => ls.length || lang === 'en' ? ls : load('en')));
  return lessonP.get(lang)!;
}

/** A story people told about a star or constellation. `obj` is its main subject; it also shows on the `also` pages. */
export interface Myth { id: string; obj: ObjId; also: ObjId[]; title: string; origin: string; teaser: string; text: string; }
const mythP = new Map<string, Promise<Myth[]>>();
/** Myths in the requested language, falling back to English when that language has none yet. */
export function getMyths(lang: string): Promise<Myth[]> {
  const load = (l: string) => fetch(assetUrl(`content/${l}/myths.json`)).then(r => r.ok ? r.json() as Promise<Myth[]> : []).then(m => Array.isArray(m) ? m : [], () => [] as Myth[]);
  if (!mythP.has(lang)) mythP.set(lang, load(lang).then(ms => ms.length || lang === 'en' ? ms : load('en')));
  return mythP.get(lang)!;
}

/** The app's own text about an object: a lead paragraph and a few titled sections. */
export interface About { summary: string; sections: { h: string; text: string }[]; }
const aboutP = new Map<string, Promise<Record<string, About>>>();
/** Our own texts in one language (empty when that language has none). Objects without one fall back to the encyclopedia article. */
export function getAbout(lang: string): Promise<Record<string, About>> {
  if (!aboutP.has(lang)) aboutP.set(lang, fetch(assetUrl(`content/${lang}/about.json`)).then(r => r.ok ? r.json() : {}).then(o => (o && typeof o === 'object' ? o : {}) as Record<string, About>, () => ({} as Record<string, About>)));
  return aboutP.get(lang)!;
}
