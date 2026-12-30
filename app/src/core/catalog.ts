// Loads the bundled sky catalogues (public/data) and answers "what is object X" and "search for Y".
import { ASTERISMS, asterismCentre, asterismOf } from './asterisms';
import type { Constellation, ObjId, SkyObj } from './types';
import type { BodyState } from './astro';
import { Constellation as constellationAt } from 'astronomy-engine';

export interface City { id: string; n: Record<string, string>; cc: string; lat: number; lon: number; }
interface StarName { c: string; b?: string; f?: string; n?: Record<string, string>; }
interface DsoRow { id: string; ngc: string; alt: string; kind: NonNullable<SkyObj['dsoKind']>; mag: number; dim: string; ra: number; dec: number; }

export interface Catalog {
  count: number;
  ra: Float32Array; dec: Float32Array; mag: Float32Array; bv: Float32Array; hip: Int32Array;
  hipIndex: Map<number, number>;
  starNames: Record<string, StarName>;
  constellations: Constellation[];
  conById: Map<string, Constellation>;
  dsos: DsoRow[];
  dsoById: Map<string, DsoRow>;
  bodies: Record<string, { n: Record<string, string> }>;
  cities: City[];
  /** Wikipedia article titles per language; doubles as a source of localized names. */
  wikiTitles: Record<string, Record<string, string>>;
}

const USE_ENGRAVINGS = false;

/** Where a constellation is: the middle of its stick figure, or where its name is written when it has no figure. */
export const conCentre = (c: Constellation): [number, number] => c.fc ?? c.c;

/** The middle of a constellation's stick figure and its radius in degrees. A figure drawn in separate pieces (Serpens is
 *  two) uses its biggest piece, so the middle lands on stars and not in the gap between the pieces. */
function figureCentre(c: Constellation): { c: [number, number]; r: number } | null {
  const key = (ra: number, dec: number) => `${ra.toFixed(2)},${dec.toFixed(2)}`;
  const pts = new Map<string, [number, number]>(), parent = new Map<string, string>();
  const root = (k: string): string => { let r = k; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(k, r); return r; };
  for (const line of c.lines) {
    let prev: string | null = null;
    for (let i = 0; i + 1 < line.length; i += 2) {
      const k = key(line[i], line[i + 1]); if (!pts.has(k)) { pts.set(k, [line[i], line[i + 1]]); parent.set(k, k); }
      if (prev) parent.set(root(k), root(prev)); prev = k;
    }
  }
  if (!pts.size) return null;
  const groups = new Map<string, [number, number][]>();
  for (const [k, p] of pts) { const r = root(k); groups.set(r, [...(groups.get(r) ?? []), p]); }
  const piece = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  const vec = ([ra, dec]: [number, number]) => { const a = ra * Math.PI / 180, d = dec * Math.PI / 180; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
  let x = 0, y = 0, z = 0; for (const p of piece) { const v = vec(p); x += v[0]; y += v[1]; z += v[2]; }
  const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
  const r = Math.max(...piece.map(p => { const v = vec(p); return Math.acos(Math.max(-1, Math.min(1, v[0] * x + v[1] * y + v[2] * z))) * 180 / Math.PI; }));
  return { c: [((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360, Math.asin(z) * 180 / Math.PI], r };
}
const BASE = import.meta.env.BASE_URL;
export const assetUrl = (p: string) => BASE + p;
async function getJson<T>(p: string, fallback?: T): Promise<T> {
  try { const r = await fetch(assetUrl(p)); if (!r.ok) throw new Error(String(r.status)); return await r.json() as T; }
  catch (e) { if (fallback !== undefined) return fallback; throw e; }
}

export async function loadCatalog(): Promise<Catalog> {
  const [stars, starNames, constellations, dsos, bodies, cities, wikiTitles, figures] = await Promise.all([
    getJson<{ count: number; data: number[] }>('data/stars.json'),
    getJson<Record<string, StarName>>('data/starnames.json'),
    getJson<Constellation[]>('data/constellations.json'),
    getJson<DsoRow[]>('data/dsos.json'),
    getJson<Catalog['bodies']>('data/bodies.json'),
    getJson<City[]>('data/cities.json', []),
    getJson<Catalog['wikiTitles']>('content/wiki-titles.json', {}),
    getJson<Record<string, NonNullable<Constellation['art']>>>('data/figures.json', {}),
  ]);
  // Figure set: the engraved drawings (figures.json) where available, the original paintings otherwise.
  // Delete figures.json (or set USE_ENGRAVINGS to false) to go back to the paintings everywhere.
  for (const c of constellations) { const f = figureCentre(c); if (f) { c.fc = f.c; c.fr = f.r; } }
  for (const c of constellations) { if (c.art) c.art.f = 'art/' + c.art.f; if (USE_ENGRAVINGS && figures[c.id]) c.art = figures[c.id]; }
  const n = stars.count, d = stars.data;
  const cat: Catalog = {
    count: n, ra: new Float32Array(n), dec: new Float32Array(n), mag: new Float32Array(n), bv: new Float32Array(n), hip: new Int32Array(n),
    hipIndex: new Map(), starNames, constellations, conById: new Map(constellations.map(c => [c.id, c])),
    dsos, dsoById: new Map(dsos.map(o => [o.id, o])), bodies, cities, wikiTitles,
  };
  for (let i = 0; i < n; i++) {
    cat.ra[i] = d[i * 5]; cat.dec[i] = d[i * 5 + 1]; cat.mag[i] = d[i * 5 + 2]; cat.bv[i] = d[i * 5 + 3]; cat.hip[i] = d[i * 5 + 4];
    cat.hipIndex.set(d[i * 5 + 4], i);
  }
  return cat;
}

const stripParens = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, '');
/** Adds names taken from Wikipedia titles for languages the catalogue itself lacks. */
function withWikiNames(cat: Catalog, id: ObjId, names: Record<string, string>) {
  const w = cat.wikiTitles[id]; if (!w) return names;
  for (const [lang, title] of Object.entries(w)) if (lang !== 'en' && !names[lang]) names[lang] = stripParens(title);
  return names;
}

/** Resolves any object id to a description. `bodies` supplies live positions for the Sun, Moon and planets. */
export function getObj(cat: Catalog, id: ObjId, bodies: BodyState[] = []): SkyObj | null {
  if (id === 'sun' || id === 'moon' || id.startsWith('planet:')) {
    const key = id.replace('planet:', ''), b = bodies.find(x => x.id === id);
    return { id, kind: id === 'sun' ? 'sun' : id === 'moon' ? 'moon' : 'planet', ra: b?.ra ?? 0, dec: b?.dec ?? 0, mag: b?.mag ?? 0, names: { ...(cat.bodies[key]?.n ?? { en: key }) } };
  }
  if (id.startsWith('star:')) {
    const hip = +id.slice(5), i = cat.hipIndex.get(hip); if (i === undefined) return null;
    const sn = cat.starNames[hip], names: Record<string, string> = sn?.n ? { ...sn.n } : {};
    if (!names.en) names.en = sn?.b ? `${sn.b} ${sn.c}` : sn?.f ? `${sn.f} ${sn.c}` : `HIP ${hip}`;
    return { id, kind: 'star', ra: cat.ra[i], dec: cat.dec[i], mag: cat.mag[i], bv: cat.bv[i], names: withWikiNames(cat, id, names), con: sn?.c, bayer: sn?.b, flam: sn?.f };
  }
  if (id.startsWith('con:')) {
    const c = cat.conById.get(id.slice(4)); if (!c) return null;
    // English uses the official Latin names (Orion, Ursa Major); the everyday English name is the designation line.
    // The middle of the drawn figure, not the spot where the name is written: guiding and flying go to the stars themselves.
    const [ra, dec] = conCentre(c);
    return { id, kind: 'constellation', ra, dec, mag: 0, names: { ...c.n, en: c.n.la }, con: c.id };
  }
  if (id.startsWith('pat:')) {
    const a = asterismOf(id); if (!a) return null; const [ra, dec] = asterismCentre(cat, a);
    return { id, kind: 'asterism', ra, dec, mag: 0, names: { ...a.names }, con: a.con };
  }
  if (id.startsWith('dso:')) {
    const o = cat.dsoById.get(id.slice(4)); if (!o) return null;
    return { id, kind: 'dso', ra: o.ra, dec: o.dec, mag: o.mag, names: withWikiNames(cat, id, { en: o.alt || o.id }), dsoKind: o.kind, dim: o.dim, ngc: o.ngc, con: conAt(o.ra, o.dec) };
  }
  return null;
}

const conMemo = new Map<string, string>();
/** IAU constellation that holds a J2000 position (degrees). */
function conAt(ra: number, dec: number): string {
  const k = ra + ',' + dec; let c: string | undefined = conMemo.get(k);
  if (!c) { c = constellationAt(ra / 15, dec).symbol; conMemo.set(k, c); }
  return c;
}

/** Name in the requested language with sensible fallbacks. */
export function nameOf(o: SkyObj | null, lang: string): string {
  if (!o) return '';
  return o.names[lang] || o.names.en || o.names.la || o.id;
}
/** Short catalogue designation shown next to the name: "α Ori", "M31", Latin constellation name. */
export function designationOf(cat: Catalog, o: SkyObj, lang: string): string {
  if (o.kind === 'star') return o.bayer ? `${o.bayer} ${o.con}` : o.flam ? `${o.flam} ${o.con}` : `HIP ${o.id.slice(5)}`;
  if (o.kind === 'dso') return o.id.slice(4);
  if (o.kind === 'constellation') { const la = o.names.la, common = cat.conById.get(o.id.slice(4))?.n.en ?? ''; return lang === 'en' ? (common && common !== la ? common : '') : (la && la !== nameOf(o, lang) ? la : ''); }
  return '';
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-֑ͯ-ׇ]/g, '').replace(/['׳’`"״]/g, '').trim();

export interface SearchHit { id: ObjId; name: string; score: number; }
let searchCache: { lang: string; rows: { id: ObjId; keys: string[]; name: string; weight: number }[] } | null = null;

function buildSearch(cat: Catalog, lang: string) {
  const rows: NonNullable<typeof searchCache>['rows'] = [];
  const add = (id: ObjId, weight: number, extra: string[] = []) => {
    const o = getObj(cat, id); if (!o) return;
    const name = nameOf(o, lang);
    rows.push({ id, name, weight, keys: [name, o.names.en, o.names.la, designationOf(cat, o, lang), ...extra].filter(Boolean).map(norm) });
  };
  ['sun', 'moon', 'planet:mercury', 'planet:venus', 'planet:mars', 'planet:jupiter', 'planet:saturn', 'planet:uranus', 'planet:neptune', 'planet:pluto'].forEach(id => add(id, 100));
  // Well-known star patterns that are part of a constellation: searching for one finds the constellation.
  const PATTERNS: Record<string, string[]> = {
    Her: ['אבן הראשה', 'Keystone'], Cru: ['צלב הדרום', 'Southern Cross'],
  };
  cat.constellations.forEach(c => add('con:' + c.id, 60 - c.rank * 5, [c.id, c.common?.en ?? '', ...(PATTERNS[c.id] ?? [])]));
  // Star groups that cross constellations: searching finds their brightest star.
  // Star patterns (Orion's Belt, the Big Dipper, the Summer Triangle…) are objects of their own.
  for (const a of ASTERISMS) add('pat:' + a.key, 62, [a.names.en, a.names.he, ...a.aka]);
  for (const [hip, sn] of Object.entries(cat.starNames)) if (sn.n) { const i = cat.hipIndex.get(+hip)!; add('star:' + hip, 50 - cat.mag[i] * 5); }
  const CLUSTERS: Record<string, string[]> = { M45: ['פליאדות', 'כימה', 'שבע האחיות', 'Seven Sisters', 'Subaru'], M44: ['כוורת', 'Beehive'] };
  cat.dsos.forEach(o => add('dso:' + o.id, 30 - o.mag * 2, [o.ngc, /^M\d/.test(o.id) ? o.id.replace('M', 'messier ') : o.id, ...(CLUSTERS[o.id] ?? [])]));
  searchCache = { lang, rows };
}

/** `aliases` are extra names per object id (names the user bought); they are matched first. */
export function searchObjects(cat: Catalog, query: string, lang: string, limit = 30, aliases: Record<ObjId, string> = {}): SearchHit[] {
  if (!searchCache || searchCache.lang !== lang) buildSearch(cat, lang);
  const q = norm(query); if (!q) return [];
  const hits: SearchHit[] = [];
  for (const [id, alias] of Object.entries(aliases)) if (norm(alias).includes(q)) hits.push({ id, name: alias, score: 1000 });
  for (const r of searchCache!.rows) {
    if (aliases[r.id] && hits.some(h => h.id === r.id)) continue;
    let best = 0;
    for (const k of r.keys) { if (k === q) best = Math.max(best, 300); else if (k.startsWith(q)) best = Math.max(best, 200); else if (k.includes(q)) best = Math.max(best, 100); }
    if (best) hits.push({ id: r.id, name: r.name, score: best + r.weight });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
export const invalidateSearch = () => { searchCache = null; };
